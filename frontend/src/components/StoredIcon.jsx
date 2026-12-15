import {
  Armchair, Banknote, Clock, Coffee, CreditCard, CupSoda, Donut, CakeSlice, Cupcake,
  Pizza, Sandwich, Salad, Soup, Smartphone, PartyPopper, Utensils, X,
} from "lucide-react";

const storedIcons = {
  "☕": Coffee, "🍵": Coffee, "🧃": CupSoda, "🍕": Pizza, "🥪": Sandwich,
  "🍰": CakeSlice, "🧁": Cupcake, "🍩": Donut, "🥗": Salad, "🍜": Soup,
  "🍽": Utensils, "🕐": Clock, "🎉": PartyPopper, "💵": Banknote,
  "💳": CreditCard, "📱": Smartphone, "🪑": Armchair, "✕": X,
};

export default function StoredIcon({ value }) {
  const Icon = storedIcons[String(value || "").replaceAll("\uFE0F", "")] || Utensils;
  return <Icon aria-hidden="true" />;
}
