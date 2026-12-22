import type { ProductAvailability } from "@goat2caps/shared";
import { Badge } from "../ui/Feedback.js";

const LABELS: Record<ProductAvailability, { text: string; tone: "success" | "warning" | "neutral" }> = {
  IN_STOCK: { text: "Disponible", tone: "success" },
  ON_DEMAND: { text: "Bajo pedido", tone: "warning" },
  UNAVAILABLE: { text: "No disponible", tone: "neutral" }
};

export function AvailabilityBadge({ availability, leadTimeDays }: { availability: ProductAvailability; leadTimeDays?: number }) {
  const label = LABELS[availability];
  return (
    <Badge tone={label.tone}>
      {label.text}{availability === "ON_DEMAND" && leadTimeDays ? ` · ~${leadTimeDays} días` : ""}
    </Badge>
  );
}
