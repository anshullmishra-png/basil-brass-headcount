import { redirect } from "next/navigation";

/** Reader rules moved to the dashboard's Rules & learning tab. */
export default function RulesPage() { redirect("/dashboard/rules"); }
