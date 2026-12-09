// /assets/prompts has no page of its own (the list is a Kho tab): the breadcrumb link lands here -> the tab.
import { redirect } from "next/navigation"

export default function PromptsIndex() {
  redirect("/assets?tab=prompts")
}
