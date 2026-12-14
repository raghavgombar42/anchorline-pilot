import { REPRESENTATIVE_FAMILY } from "@/lib/families";
import FamilyPage from "./[id]/page";

export const dynamic = "force-dynamic";
export default function Representative() {
  return <FamilyPage params={Promise.resolve({ id: String(REPRESENTATIVE_FAMILY) })} />;
}
