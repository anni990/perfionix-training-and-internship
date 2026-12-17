import { CustomCursor } from "@/components/cursor/CustomCursor";
import { SceneShell } from "@/components/3d/SceneShell";
import { Footer } from "@/components/layout/Footer";
import { Navbar } from "@/components/layout/Navbar";
import { SmoothScrollProvider } from "@/components/layout/SmoothScrollProvider";
import { DeploymentVersionGuard } from "@/components/public/DeploymentVersionGuard";

export default function PublicLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <SmoothScrollProvider>
      <div className="relative min-h-screen flex flex-col">
        <DeploymentVersionGuard />
        <SceneShell />
        <CustomCursor />
        <Navbar />
        <main className="relative z-10 flex-1">{children}</main>
        <Footer />
      </div>
    </SmoothScrollProvider>
  );
}
