import type { CardData } from "./engine/types";

export default function Card({ data }: { data: CardData | null }) {
  if (!data)
    return (
      <div
        key="back"
        className="card back"
        role="img"
        aria-label="Face-down card"
      />
    );
  const suitNames: Record<string, string> = {
    "♥": "hearts",
    "♦": "diamonds",
    "♠": "spades",
    "♣": "clubs",
  };
  return (
    <div
      key="face"
      className={`card${["♥", "♦"].includes(data.suit) ? " red" : ""}`}
      role="img"
      aria-label={`${data.rank} of ${suitNames[data.suit] || "unspecified suit"}`}
    >
      <span className="card-corner" aria-hidden="true">
        {data.rank}
        <small>{data.suit}</small>
      </span>
      <span className="card-center" aria-hidden="true">
        {data.suit}
      </span>
      <span className="card-bottom" aria-hidden="true">
        {data.rank}
      </span>
    </div>
  );
}
