/**
 * Who may do what. Shared by the server (which enforces it) and the dashboard (which hides
 * what you can't use). Add a new part here and it appears in the Team access editor.
 */

export type Role = "super_admin" | "admin" | "staff" | "production" | "editor" | "sales";

/** Business parts, each with "view" and "edit" ("edit" includes "view"). */
export const PARTS = [
  { id: "trips", label: "Trips (vehicles, loads, return check)" },
  { id: "sales", label: "Sales (all points of sale)" },
  { id: "customers", label: "Customers & debts" },
  { id: "close", label: "Daily close (cash & stock)" },
  { id: "production", label: "Production & damaged bags" },
  { id: "people", label: "Vehicles, drivers & workers" },
  { id: "pay", label: "Staff pay, attendance & targets" },
  { id: "money", label: "Expenses, bank deposits & roll orders" },
  { id: "reports", label: "Overview, analysis & profit" },
] as const;
export type Part = (typeof PARTS)[number]["id"];
export type PartAccess = `${Part}:view` | `${Part}:edit`;

/** Website & system permissions (from before the management system). */
export type SitePermission = "editContent" | "viewSubscribers" | "handleOrders" | "handleMessages" | "manageTeam";
export type SystemPermission = "settings:edit" | "audit:view" | "errors:view";
export type Permission = SitePermission | SystemPermission | PartAccess;

const ALL_PARTS: PartAccess[] = PARTS.flatMap((p) => [`${p.id}:view`, `${p.id}:edit`] as PartAccess[]);
const SITE_ALL: SitePermission[] = ["editContent", "viewSubscribers", "handleOrders", "handleMessages", "manageTeam"];

/** Ticks a new staff member starts with (the admin can change them). */
export const STAFF_DEFAULT: PartAccess[] = [
  "trips:edit", "sales:edit", "customers:edit", "close:edit", "people:view", "production:view", "reports:view",
];

export const ROLE_INFO: Record<Role, { label: string; help: string }> = {
  super_admin: { label: "Super admin", help: "Everything, plus the developer tools (error log)." },
  admin: { label: "Admin", help: "Everything in the business and the website." },
  staff: { label: "Staff (choose parts)", help: "Manager, secretary or sales rep: only the parts you tick." },
  production: { label: "Production", help: "Only production entries and damaged bags." },
  editor: { label: "Website editor", help: "Website content, blog and newsletter." },
  sales: { label: "Website orders", help: "Website orders and messages." },
};

/** Parts a staff member may be given, as chosen in the Team page (others are ignored). */
export const GRANTABLE: Permission[] = [...ALL_PARTS, "handleOrders", "handleMessages", "editContent", "viewSubscribers"];

/** The full list of what someone may do. */
export function permissionsFor(role: Role, custom: readonly string[] = []): Permission[] {
  let list: Permission[];
  switch (role) {
    case "super_admin":
      list = [...SITE_ALL, ...ALL_PARTS, "settings:edit", "audit:view", "errors:view"];
      break;
    case "admin":
      list = [...SITE_ALL, ...ALL_PARTS, "settings:edit", "audit:view"];
      break;
    case "production":
      list = ["production:edit", "production:view"];
      break;
    case "editor":
      list = ["editContent", "viewSubscribers"];
      break;
    case "sales":
      list = ["handleOrders", "handleMessages"];
      break;
    case "staff":
      list = custom.filter((p): p is Permission => (GRANTABLE as string[]).includes(p));
      break;
    default:
      list = [];
  }
  // "edit" always includes "view".
  for (const p of [...list]) if (p.endsWith(":edit")) list.push(p.replace(":edit", ":view") as Permission);
  return [...new Set(list)];
}

export const isAdminRole = (r: Role) => r === "admin" || r === "super_admin";
