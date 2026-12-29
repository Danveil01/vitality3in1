"use client";

/** The list of business screens (menu order, who may see each one) and the screen switcher. */
import type { Permission } from "@/lib/permissions";
import {
  AuditView, BizSettingsView, CloseView, CustomersView, ErrorsView, PeopleView, ProductionView, SalesView, TodayView, TripsView,
  type BizProps, type BizTab,
} from "./Business";
import { AnalysisView, AttendanceView, MoneyView, PayView, RollsView, TargetsView } from "./BusinessMore";

export { api } from "./Business";
export type { BizTab, Boot } from "./Business";

export type BizGroup = "daily" | "people" | "money" | "system";
export const BIZ_TABS: { id: BizTab; label: string; icon: string; group: BizGroup; need: Permission[]; help: string }[] = [
  { id: "today", label: "Today", icon: "home", group: "daily", need: ["reports:view"], help: "Today’s figures at a glance." },
  { id: "analysis", label: "Analysis", icon: "chart", group: "daily", need: ["reports:view"], help: "Are sales going up or down? Trends, comparisons, breakdowns and warning signs." },
  { id: "trips", label: "Trips", icon: "truck", group: "daily", need: ["trips:view"], help: "Vehicles going out with bags, and the money and bags they bring back." },
  { id: "sales", label: "Sales", icon: "receipt", group: "daily", need: ["sales:view"], help: "Record sales from every point of sale: road, own truck, 3P, office and phone orders." },
  { id: "customers", label: "Customers & debts", icon: "users", group: "daily", need: ["customers:view"], help: "Who buys from us, what they owe and what they have paid." },
  { id: "close", label: "Daily close", icon: "check", group: "daily", need: ["close:view"], help: "End of day: count the cash and the bags, and compare with what the system expects." },
  { id: "production", label: "Production", icon: "factory", group: "daily", need: ["production:view"], help: "Bags produced, rolls used and damaged bags." },
  { id: "rolls", label: "Roll orders & profit", icon: "roll", group: "money", need: ["money:view", "production:view"], help: "Film-roll orders, the batch in use, and profit per order." },
  { id: "money", label: "Expenses & bank", icon: "wallet", group: "money", need: ["money:view"], help: "Expenses, maintenance and money taken to the bank." },
  { id: "attendance", label: "Attendance", icon: "calendar", group: "people", need: ["pay:view"], help: "Who worked each day." },
  { id: "pay", label: "Staff pay", icon: "cash", group: "people", need: ["pay:view"], help: "What each person earned, chop money, advances and month-end pay." },
  { id: "targets", label: "Targets & bonuses", icon: "trophy", group: "people", need: ["pay:view"], help: "Monthly targets for drivers and vehicles: reach this, earn this extra." },
  { id: "people", label: "Vehicles & workers", icon: "id", group: "people", need: ["people:view"], help: "Trucks, motorbikes, drivers, mates and operators, and how each person is paid." },
  { id: "bizsettings", label: "Business settings", icon: "gear", group: "system", need: ["settings:edit"], help: "Commission, 3P prices, the daily summary and how the business works." },
  { id: "audit", label: "Audit log", icon: "list", group: "system", need: ["audit:view"], help: "Every change, who made it and when." },
  { id: "errors", label: "Error log", icon: "bug", group: "system", need: ["errors:view"], help: "Developer only: errors recorded by the system." },
];
export const GROUP_LABEL: Record<BizGroup, string> = { daily: "Business", money: "Money", people: "People", system: "System" };

export function BusinessScreen({ tab, ...p }: BizProps & { tab: BizTab }) {
  switch (tab) {
    case "today": return <TodayView {...p} />;
    case "analysis": return <AnalysisView {...p} />;
    case "trips": return <TripsView {...p} />;
    case "sales": return <SalesView {...p} />;
    case "customers": return <CustomersView {...p} />;
    case "close": return <CloseView {...p} />;
    case "production": return <ProductionView {...p} />;
    case "rolls": return <RollsView {...p} />;
    case "money": return <MoneyView {...p} />;
    case "attendance": return <AttendanceView {...p} />;
    case "pay": return <PayView {...p} />;
    case "targets": return <TargetsView {...p} />;
    case "people": return <PeopleView {...p} />;
    case "bizsettings": return <BizSettingsView {...p} />;
    case "audit": return <AuditView {...p} />;
    case "errors": return <ErrorsView {...p} />;
  }
}
