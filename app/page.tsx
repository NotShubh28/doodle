import { AppLockGate } from "@/components/app-lock-gate";
import { Assistant } from "./assistant";

export default function Home() {
  return (
    <AppLockGate>
      <Assistant />
    </AppLockGate>
  );
}
