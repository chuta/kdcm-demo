// Role → permitted actions. The server checks this on every command.
import type { Role } from "./types";

export const ACTIONS = {
  "participant.register": ["admin", "public"],
  "participant.approve": ["admin"],
  "participant.reject": ["admin"],
  "participant.suspend": ["compliance"],
  "participant.reinstate": ["compliance"],
  "catalogue.configure": ["admin"],
  "scheme.create": ["admin", "certifier"],
  "lot.deliver": ["cooperative"],
  "inventory.intake": ["warehouse"],
  "inventory.sendForCertification": ["warehouse"],
  "receipt.issue": ["warehouse"],
  "receipt.cancel": ["admin"],
  "delivery.confirmRelease": ["warehouse"],
  "certification.record": ["certifier"],
  "certification.decide": ["certifier"],
  "certification.resubmit": ["certifier", "warehouse", "cooperative"],
  "contract.edit": ["admin"],
  "contract.submit": ["admin"],
  "contract.approve": ["admin"], // simulated CMA decision, triggered from the admin desk
  "listing.create": ["cooperative"],
  "listing.withdraw": ["cooperative", "admin"],
  "listing.publish": ["admin"],
  "listing.decline": ["admin"],
  "listing.setReserve": ["cooperative", "broker", "admin"],
  "sale.decide": ["cooperative", "broker", "admin"],
  "order.place": ["buyer", "broker"],
  "order.cancel": ["buyer", "broker"],
  "broker.acknowledgeDisclosure": ["broker", "buyer"],
  "session.open": ["admin"],
  "session.close": ["admin"],
  "session.halt": ["admin", "compliance"],
  "session.resume": ["admin"],
  "market.killSwitch": ["admin"],
  "settlement.confirmPayment": ["bank"],
  "settlement.reconcile": ["bank"],
  "funds.notifyDeposit": ["buyer", "broker"],
  "funds.creditDeposit": ["bank"],
  "funds.withdraw": ["buyer"],
  "settlement.dispute": ["buyer", "cooperative", "broker"],
  "settlement.resolve": ["compliance"],
  "limits.set": ["compliance"],
  "alerts.review": ["compliance"],
  "sandbox.configure": ["admin"],
  "clock.advance": ["admin"],
  "notifications.read": ["cooperative", "warehouse", "certifier", "buyer", "broker", "bank", "admin", "compliance"],
  "notifications.configure": ["admin"],
  "recon.run": ["admin", "bank"],
  "recon.propose": ["bank", "admin"],
  "recon.approve": ["admin", "compliance"],
  "recon.signOff": ["admin", "compliance"],
} satisfies Record<string, Role[]>;

export type Action = keyof typeof ACTIONS;

export function roleCan(role: Role, action: Action): boolean {
  return (ACTIONS[action] as readonly Role[]).includes(role);
}

export const ROLE_LABELS: Record<Role, string> = {
  cooperative: "Producer / cooperative",
  warehouse: "Warehouse operator",
  certifier: "Certification officer",
  buyer: "Buyer / trader",
  broker: "Broker / exchange member",
  bank: "Settlement bank",
  admin: "Exchange administrator",
  compliance: "Compliance / risk officer",
  public: "Public",
};
