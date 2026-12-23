import { workspace } from "@/lib/workspace";
import { LocalWorkbench } from "@/components/local-workbench";

export const dynamic = "force-dynamic";
export default function Page() {
  return <LocalWorkbench initial={workspace()} />;
}
