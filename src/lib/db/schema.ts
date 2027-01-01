/**
 * The database schema: one place for collections, fields, relations and indexes.
 * TypeScript types for queries and results are derived from these definitions.
 */

export type FieldKind = "string" | "int" | "float" | "boolean" | "date" | "json" | "strings";

/** `T` is the value type when read, `Required` says whether `create` must supply it. */
export interface Field<T = unknown, Required extends boolean = boolean> {
  kind: FieldKind;
  required: Required;
  nullable?: boolean;
  values?: readonly string[];
  fallback?: () => unknown;
  /** Set automatically on every write. */
  touch?: boolean;
  /** Name in MongoDB, when it differs from the name in code. */
  column?: string;
  /** Phantom property that carries `T` for type inference. */
  _type?: T;
}

const field = <T>(kind: FieldKind): Field<T, true> => ({ kind, required: true });

const string = () => field<string>("string");
const int = () => field<number>("int");
const float = () => field<number>("float");
const boolean = () => field<boolean>("boolean");
const date = () => field<Date>("date");
const json = () => field<unknown>("json");

const stringList = (): Field<string[], false> => ({
  kind: "strings",
  required: false,
  fallback: () => [],
});

const oneOf = <const V extends readonly string[]>(values: V): Field<V[number], true> => ({
  kind: "string",
  required: true,
  values,
});

const optional = <T>(f: Field<T, boolean>): Field<T | null, false> => ({
  ...(f as Field<T | null, boolean>),
  required: false,
  nullable: true,
});

const byDefault = <T>(f: Field<T, boolean>, value: T | (() => T)): Field<T, false> => ({
  ...f,
  required: false,
  fallback: typeof value === "function" ? (value as () => T) : () => value,
});

const column = <T, R extends boolean>(name: string, f: Field<T, R>): Field<T, R> => ({
  ...f,
  column: name,
});

/** String `_id`, generated when not supplied. */
const id = (): Field<string, false> => ({
  kind: "string",
  required: false,
  column: "_id",
  fallback: () => `c${crypto.randomUUID().replace(/-/g, "")}`,
});

const createdAt = () => byDefault(date(), () => new Date());
const updatedAt = (): Field<Date, false> => ({ ...createdAt(), touch: true });

/* ----------------------------------- Enums -------------------------------- */

const REGISTRATION_STATUS = ["Pending", "Confirmed", "Failed"] as const;
const PAYMENT_CHANNEL = ["MANUAL_QR", "CASHFREE"] as const;
const ACTIVE_PAYMENT_GATEWAY = ["CASHFREE", "QR"] as const;
const PAYMENT_STATUS = [
  "Pending",
  "Success",
  "Failed",
  "Verified",
  "Rejected",
  "PENDING_VERIFICATION",
  "VERIFIED",
  "REJECTED",
  "SUCCESS",
  "FAILED",
  "PENDING",
] as const;
const VERIFICATION_STATUS = ["PENDING", "APPROVED", "REJECTED"] as const;
const REVIEW_STATUS = ["PENDING_REVIEW", "GRADED", "NEEDS_REVISION"] as const;
const DOUBT_STATUS = ["PENDING", "RESOLVED"] as const;
const NOTIFICATION_EVENT_TYPE = ["PAYMENT_APPROVED", "PAYMENT_REJECTED"] as const;
const DELIVERY_STATUS = ["NOT_SENT", "READY", "CANCELLED"] as const;
const CHECKOUT_STATUS = ["INITIATED", "PROCESSING", "FAILED", "COMPLETED", "EXPIRED"] as const;
const STUDENT_NOTIFICATION_TYPE = [
  "ASSIGNMENT_PUBLISHED",
  "ASSIGNMENT_UPDATED",
  "ASSIGNMENT_DEADLINE_UPDATED",
  "ASSIGNMENT_ATTACHMENT_UPDATED",
  "ASSIGNMENT_SUBMISSION_SUCCESS",
  "ASSIGNMENT_EVALUATED",
  "MEETING_SCHEDULED",
  "MEETING_UPDATED",
  "MEETING_RESCHEDULED",
  "MEETING_CANCELLED",
  "DOUBT_REPLIED",
  "DOUBT_RESOLVED",
] as const;

/* ---------------------------------- Models -------------------------------- */

export interface Index {
  fields: readonly string[];
  unique?: boolean;
}

const unique = (...fields: string[]): Index => ({ fields, unique: true });
const index = (...fields: string[]): Index => ({ fields });

const model = <F extends Record<string, Field>>(
  collection: string,
  fields: F,
  indexes: Index[] = []
) => ({ collection, fields, indexes });

export const models = {
  registrationCycle: model(
    "RegistrationCycle",
    {
      id: id(),
      cycle_number: int(),
      name: string(),
      max_limit: byDefault(int(), 10),
      is_open: byDefault(boolean(), true),
      manually_closed: byDefault(boolean(), false),
      next_open_at: optional(date()),
      closed_at: optional(date()),
      created_at: createdAt(),
      updated_at: updatedAt(),
    },
    [unique("cycle_number"), index("is_open")]
  ),

  student: model(
    "Student",
    {
      id: id(),
      registration_id: optional(string()),
      student_name: string(),
      college_name: string(),
      branch: string(),
      academic_year: optional(string()),
      internship_course: optional(string()),
      password_hash: optional(string()),
      mobile: string(),
      email: string(),
      linkedin_url: optional(string()),
      github_url: optional(string()),
      technical_skills: stringList(),
      resume_url: optional(string()),
      resume_filename: optional(string()),
      profile_image_url: optional(string()),
      profile_image_public_id: optional(string()),
      profile_image_updated_at: optional(date()),
      registration_status: byDefault(oneOf(REGISTRATION_STATUS), "Pending"),
      cycle_id: optional(string()),
      seat_reserved_until: optional(date()),
      created_at: createdAt(),
    },
    [
      unique("mobile"),
      unique("email"),
      index("registration_id"),
      index("linkedin_url"),
      index("github_url"),
      index("cycle_id"),
      index("cycle_id", "registration_status", "seat_reserved_until"),
    ]
  ),

  pendingRegistrationCheckout: model(
    "PendingRegistrationCheckout",
    {
      id: id(),
      cycle_id: optional(string()),
      student_name: string(),
      college_name: string(),
      branch: string(),
      internship_course: optional(string()),
      password_hash: string(),
      mobile: string(),
      email: string(),
      linkedin_url: optional(string()),
      github_url: optional(string()),
      technical_skills: stringList(),
      resume_url: string(),
      resume_filename: string(),
      status: byDefault(oneOf(CHECKOUT_STATUS), "INITIATED"),
      seat_reserved_until: optional(date()),
      expires_at: date(),
      materialized_student_id: optional(string()),
      created_at: createdAt(),
      updated_at: updatedAt(),
    },
    [
      index("materialized_student_id"),
      index("email"),
      index("mobile"),
      index("status", "expires_at"),
      index("cycle_id", "seat_reserved_until"),
    ]
  ),

  pendingCashfreeOrder: model(
    "PendingCashfreeOrder",
    {
      id: id(),
      checkout_id: string(),
      cashfree_order_id: string(),
      cashfree_payment_id: optional(string()),
      payment_session_id: string(),
      amount: float(),
      original_price: optional(float()),
      discounted_price: optional(float()),
      discount_percentage: optional(int()),
      marketing_label: optional(string()),
      currency: byDefault(string(), "INR"),
      status: byDefault(oneOf(PAYMENT_STATUS), "Pending"),
      is_test_payment: byDefault(boolean(), false),
      payment_method: optional(string()),
      failure_reason: optional(string()),
      created_at: createdAt(),
      completed_at: optional(date()),
      updated_at: updatedAt(),
    },
    [unique("cashfree_order_id"), index("cashfree_payment_id"), index("checkout_id"), index("status")]
  ),

  payment: model(
    "Payment",
    {
      id: id(),
      student_id: string(),
      payment_channel: byDefault(oneOf(PAYMENT_CHANNEL), "CASHFREE"),
      cashfree_order_id: optional(string()),
      cashfree_payment_id: optional(string()),
      upi_utr: optional(string()),
      payment_session_id: optional(string()),
      amount: float(),
      original_price: optional(float()),
      discounted_price: optional(float()),
      discount_percentage: optional(int()),
      marketing_label: optional(string()),
      currency: byDefault(string(), "INR"),
      status: byDefault(oneOf(PAYMENT_STATUS), "Pending"),
      verification_status: byDefault(oneOf(VERIFICATION_STATUS), "PENDING"),
      is_test_payment: byDefault(boolean(), false),
      payment_method: optional(string()),
      failure_reason: optional(string()),
      screenshot_url: optional(string()),
      reject_reason: optional(string()),
      verified_by: optional(string()),
      reconciliation_required: byDefault(boolean(), false),
      reconciliation_note: optional(string()),
      created_at: createdAt(),
      completed_at: optional(date()),
      uploaded_at: createdAt(),
      verified_at: optional(date()),
      approved_at: optional(date()),
      rejected_at: optional(date()),
    },
    [
      index("cashfree_order_id"),
      index("cashfree_payment_id"),
      index("upi_utr"),
      index("status"),
      index("verification_status"),
      index("payment_channel"),
      index("reconciliation_required"),
      index("student_id"),
      index("created_at"),
      index("uploaded_at"),
    ]
  ),

  studentSession: model(
    "StudentSession",
    {
      id: id(),
      student_id: string(),
      token_hash: string(),
      remember_me: byDefault(boolean(), false),
      expires_at: date(),
      revoked_at: optional(date()),
      created_at: createdAt(),
      last_used_at: createdAt(),
    },
    [unique("token_hash"), index("student_id"), index("expires_at")]
  ),

  paymentVerificationLog: model(
    "PaymentVerificationLog",
    {
      id: id(),
      payment_id: string(),
      student_id: string(),
      action: string(),
      previous_status: optional(oneOf(VERIFICATION_STATUS)),
      new_status: oneOf(VERIFICATION_STATUS),
      admin_email: optional(string()),
      reason: optional(string()),
      created_at: createdAt(),
    },
    [index("payment_id", "created_at"), index("student_id", "created_at")]
  ),

  trainingModule: model(
    "TrainingModule",
    {
      id: id(),
      name: string(),
      description: byDefault(string(), ""),
      details: byDefault(string(), ""),
      sort_order: byDefault(int(), 0),
      subtopics: byDefault(json(), []),
      reference_materials: byDefault(json(), []),
      practice_questions: byDefault(json(), []),
      created_at: createdAt(),
      updated_at: updatedAt(),
    },
    [unique("name"), index("sort_order")]
  ),

  assignment: model(
    "Assignment",
    {
      id: id(),
      cycle_id: optional(string()),
      module_id: optional(string()),
      client_request_id: optional(string()),
      title: string(),
      description: string(),
      module_name: string(),
      published_at: createdAt(),
      deadline: optional(date()),
      max_marks: byDefault(int(), 100),
      is_published: byDefault(boolean(), true),
      is_archived: byDefault(boolean(), false),
      archived_at: optional(date()),
      created_by: string(),
      created_at: createdAt(),
      updated_at: updatedAt(),
    },
    [
      index("client_request_id"),
      index("cycle_id", "is_published"),
      index("is_archived", "is_published", "published_at"),
      index("module_id"),
      index("deadline"),
    ]
  ),

  assignmentAttachment: model(
    "AssignmentAttachment",
    {
      id: id(),
      assignment_id: optional(string()),
      display_name: string(),
      description: byDefault(string(), ""),
      original_filename: string(),
      file_extension: string(),
      mime_type: string(),
      file_size_bytes: int(),
      storage_url: string(),
      cloudinary_public_id: optional(string()),
      uploaded_by: string(),
      sort_order: byDefault(int(), 0),
      created_at: createdAt(),
      updated_at: updatedAt(),
    },
    [index("assignment_id", "sort_order"), index("assignment_id", "created_at")]
  ),

  assignmentSubmission: model(
    "AssignmentSubmission",
    {
      id: id(),
      assignment_id: string(),
      student_id: string(),
      github_url: string(),
      branch_name: byDefault(string(), "main"),
      note: optional(string()),
      status: byDefault(oneOf(REVIEW_STATUS), "PENDING_REVIEW"),
      marks: optional(int()),
      feedback: optional(string()),
      graded_by: optional(string()),
      submitted_at: createdAt(),
      updated_at: updatedAt(),
      graded_at: optional(date()),
    },
    [
      unique("assignment_id", "student_id"),
      index("student_id"),
      index("status"),
      index("submitted_at"),
    ]
  ),

  mentorDoubt: model(
    "MentorDoubt",
    {
      id: id(),
      student_id: string(),
      cycle_id: optional(string()),
      assignment_id: optional(string()),
      module_name: optional(string()),
      title: string(),
      description: string(),
      screenshot_url: optional(string()),
      status: byDefault(oneOf(DOUBT_STATUS), "PENDING"),
      resolved_at: optional(date()),
      resolved_by: optional(string()),
      created_at: createdAt(),
      updated_at: updatedAt(),
    },
    [index("student_id", "status"), index("cycle_id", "status"), index("created_at")]
  ),

  doubtReply: model(
    "DoubtReply",
    {
      id: id(),
      doubt_id: string(),
      author_role: string(),
      author_name: string(),
      message: string(),
      created_at: createdAt(),
    },
    [index("doubt_id", "created_at")]
  ),

  trainingMeeting: model(
    "TrainingMeeting",
    {
      id: id(),
      cycle_id: optional(string()),
      module_id: optional(string()),
      module_name: byDefault(string(), ""),
      title: string(),
      topic: string(),
      meeting_date_ist: string(),
      start_time_ist: string(),
      end_time_ist: string(),
      starts_at: date(),
      ends_at: date(),
      meeting_link: string(),
      instructor_name: byDefault(string(), "Perfionix AI Mentor"),
      is_active: byDefault(boolean(), true),
      is_completed: byDefault(boolean(), false),
      completed_at: optional(date()),
      is_cancelled: byDefault(boolean(), false),
      cancelled_at: optional(date()),
      client_request_id: optional(string()),
      created_by: string(),
      created_at: createdAt(),
      updated_at: updatedAt(),
    },
    [
      index("client_request_id"),
      index("cycle_id", "starts_at"),
      index("module_id"),
      index("is_active", "starts_at"),
    ]
  ),

  notificationEvent: model(
    "NotificationEvent",
    {
      id: id(),
      student_id: string(),
      payment_id: optional(string()),
      event_type: oneOf(NOTIFICATION_EVENT_TYPE),
      status: byDefault(oneOf(DELIVERY_STATUS), "NOT_SENT"),
      recipient_email: string(),
      subject: string(),
      html_body: string(),
      text_body: string(),
      payload: json(),
      created_at: createdAt(),
    },
    [index("student_id", "created_at"), index("event_type", "status")]
  ),

  admin: model(
    "Admin",
    { id: id(), email: string(), password_hash: string() },
    [unique("email")]
  ),

  paymentGatewaySettings: model("PaymentGatewaySettings", {
    id: byDefault(id(), "default"),
    activePaymentGateway: column(
      "active_payment_gateway",
      byDefault(oneOf(ACTIVE_PAYMENT_GATEWAY), "CASHFREE")
    ),
    tasksComingSoonMode: column("tasks_coming_soon_mode", byDefault(boolean(), false)),
    originalPrice: column("original_price", byDefault(float(), 999)),
    discountedPrice: column("discounted_price", byDefault(float(), 499)),
    discountEnabled: column("discount_enabled", byDefault(boolean(), true)),
    marketingLabel: column("marketing_label", byDefault(string(), "Limited Time Offer")),
    configVersion: column("config_version", byDefault(int(), 1)),
    updatedBy: column("updated_by", optional(string())),
    createdAt: column("created_at", createdAt()),
    updatedAt: column("updated_at", updatedAt()),
  }),

  studentNotification: model(
    "StudentNotification",
    {
      id: id(),
      student_id: string(),
      assignment_id: optional(string()),
      meeting_id: optional(string()),
      doubt_id: optional(string()),
      type: oneOf(STUDENT_NOTIFICATION_TYPE),
      title: string(),
      message: string(),
      idempotency_key: string(),
      is_read: byDefault(boolean(), false),
      read_at: optional(date()),
      created_at: createdAt(),
    },
    [
      unique("idempotency_key"),
      index("student_id", "is_read", "created_at"),
      index("student_id", "created_at"),
      index("assignment_id"),
      index("meeting_id"),
      index("doubt_id"),
    ]
  ),

  registrationIdSequence: model("RegistrationIdSequence", {
    id: byDefault(id(), "default"),
    next_number: byDefault(int(), 1),
    updated_at: updatedAt(),
  }),

  studentRegistrationIdMapping: model(
    "StudentRegistrationIdMapping",
    {
      id: id(),
      student_id: string(),
      old_registration_id: string(),
      new_registration_id: string(),
      migrated_at: createdAt(),
    },
    [unique("student_id"), unique("new_registration_id"), index("old_registration_id")]
  ),

  studentContactVerification: model(
    "StudentContactVerification",
    {
      id: id(),
      student_id: string(),
      target_type: string(),
      target_value: string(),
      code_hash: string(),
      attempts: byDefault(int(), 0),
      expires_at: date(),
      verified_at: optional(date()),
      created_at: createdAt(),
    },
    [index("student_id", "target_type", "created_at")]
  ),

  adminNotification: model(
    "AdminNotification",
    {
      id: id(),
      type: byDefault(string(), "SUBMISSION_RECEIVED"),
      title: string(),
      message: string(),
      student_id: optional(string()),
      assignment_id: optional(string()),
      submission_id: optional(string()),
      idempotency_key: string(),
      is_read: byDefault(boolean(), false),
      read_at: optional(date()),
      created_at: createdAt(),
    },
    [unique("idempotency_key"), index("is_read", "created_at"), index("created_at"), index("submission_id")]
  ),
};

export type ModelName = keyof typeof models;

/* -------------------------------- Relations ------------------------------- */

export type OnDelete = "Cascade" | "SetNull" | "NoAction";

/**
 * "one" / "optionalOne": this record holds the foreign key.
 * "many" / "child":      the other record holds the foreign key.
 */
export interface Relation<
  M extends ModelName = ModelName,
  K extends "one" | "optionalOne" | "many" | "child" = "one" | "optionalOne" | "many" | "child",
> {
  kind: K;
  model: M;
  foreignKey: string;
  onDelete?: OnDelete;
}

const belongsTo = <M extends ModelName>(
  target: M,
  foreignKey: string,
  onDelete: OnDelete
): Relation<M, "one"> => ({ kind: "one", model: target, foreignKey, onDelete });

const mayBelongTo = <M extends ModelName>(
  target: M,
  foreignKey: string,
  onDelete: OnDelete
): Relation<M, "optionalOne"> => ({ kind: "optionalOne", model: target, foreignKey, onDelete });

const hasMany = <M extends ModelName>(target: M, foreignKey: string): Relation<M, "many"> => ({
  kind: "many",
  model: target,
  foreignKey,
});

const hasOne = <M extends ModelName>(target: M, foreignKey: string): Relation<M, "child"> => ({
  kind: "child",
  model: target,
  foreignKey,
});

export const relations = {
  registrationCycle: {
    students: hasMany("student", "cycle_id"),
    assignments: hasMany("assignment", "cycle_id"),
    doubts: hasMany("mentorDoubt", "cycle_id"),
    meetings: hasMany("trainingMeeting", "cycle_id"),
    checkout_drafts: hasMany("pendingRegistrationCheckout", "cycle_id"),
  },
  student: {
    cycle: mayBelongTo("registrationCycle", "cycle_id", "SetNull"),
    payments: hasMany("payment", "student_id"),
    sessions: hasMany("studentSession", "student_id"),
    verification_logs: hasMany("paymentVerificationLog", "student_id"),
    submissions: hasMany("assignmentSubmission", "student_id"),
    doubts: hasMany("mentorDoubt", "student_id"),
    notifications: hasMany("notificationEvent", "student_id"),
    in_app_notifications: hasMany("studentNotification", "student_id"),
    checkout_drafts: hasMany("pendingRegistrationCheckout", "materialized_student_id"),
    registration_id_mapping: hasOne("studentRegistrationIdMapping", "student_id"),
    contact_verifications: hasMany("studentContactVerification", "student_id"),
  },
  pendingRegistrationCheckout: {
    cycle: mayBelongTo("registrationCycle", "cycle_id", "SetNull"),
    materialized_student: mayBelongTo("student", "materialized_student_id", "SetNull"),
    orders: hasMany("pendingCashfreeOrder", "checkout_id"),
  },
  pendingCashfreeOrder: {
    checkout: belongsTo("pendingRegistrationCheckout", "checkout_id", "Cascade"),
  },
  payment: {
    student: belongsTo("student", "student_id", "Cascade"),
    verification_logs: hasMany("paymentVerificationLog", "payment_id"),
    notifications: hasMany("notificationEvent", "payment_id"),
  },
  studentSession: {
    student: belongsTo("student", "student_id", "Cascade"),
  },
  paymentVerificationLog: {
    payment: belongsTo("payment", "payment_id", "Cascade"),
    student: belongsTo("student", "student_id", "Cascade"),
  },
  trainingModule: {
    assignments: hasMany("assignment", "module_id"),
    meetings: hasMany("trainingMeeting", "module_id"),
  },
  assignment: {
    cycle: mayBelongTo("registrationCycle", "cycle_id", "SetNull"),
    module: mayBelongTo("trainingModule", "module_id", "NoAction"),
    submissions: hasMany("assignmentSubmission", "assignment_id"),
    doubts: hasMany("mentorDoubt", "assignment_id"),
    attachments: hasMany("assignmentAttachment", "assignment_id"),
    notifications: hasMany("studentNotification", "assignment_id"),
  },
  assignmentAttachment: {
    assignment: mayBelongTo("assignment", "assignment_id", "Cascade"),
  },
  assignmentSubmission: {
    assignment: belongsTo("assignment", "assignment_id", "Cascade"),
    student: belongsTo("student", "student_id", "Cascade"),
  },
  mentorDoubt: {
    student: belongsTo("student", "student_id", "Cascade"),
    cycle: mayBelongTo("registrationCycle", "cycle_id", "SetNull"),
    assignment: mayBelongTo("assignment", "assignment_id", "SetNull"),
    replies: hasMany("doubtReply", "doubt_id"),
    notifications: hasMany("studentNotification", "doubt_id"),
  },
  doubtReply: {
    doubt: belongsTo("mentorDoubt", "doubt_id", "Cascade"),
  },
  trainingMeeting: {
    cycle: mayBelongTo("registrationCycle", "cycle_id", "SetNull"),
    module: mayBelongTo("trainingModule", "module_id", "SetNull"),
    notifications: hasMany("studentNotification", "meeting_id"),
  },
  notificationEvent: {
    student: belongsTo("student", "student_id", "Cascade"),
    payment: mayBelongTo("payment", "payment_id", "SetNull"),
  },
  admin: {},
  paymentGatewaySettings: {},
  studentNotification: {
    student: belongsTo("student", "student_id", "Cascade"),
    assignment: mayBelongTo("assignment", "assignment_id", "SetNull"),
    meeting: mayBelongTo("trainingMeeting", "meeting_id", "SetNull"),
    doubt: mayBelongTo("mentorDoubt", "doubt_id", "SetNull"),
  },
  registrationIdSequence: {},
  studentRegistrationIdMapping: {
    student: belongsTo("student", "student_id", "Cascade"),
  },
  studentContactVerification: {
    student: belongsTo("student", "student_id", "Cascade"),
  },
  adminNotification: {},
};
