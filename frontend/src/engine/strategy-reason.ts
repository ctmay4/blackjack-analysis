import type { Recommendation } from "./types";

/** Short teaching explanations, not estimates of the value of a specific play. */
export function strategyReason({
  action,
  handKind,
  playerTotal,
  dealerCard,
}: Recommendation): string {
  switch (action) {
    case "hit":
      if (handKind === "soft")
        return "You can take one card without busting because the ace can count as 1 instead of 11.";
      if (playerTotal <= 11)
        return "You can take one card without busting. Hitting gives this low total a chance to improve.";
      return "This total is unlikely to win by standing against this upcard. Hitting risks a bust, but gives you a chance to make a stronger hand.";
    case "stand":
      if (handKind === "soft")
        return "Your ace is already counting as 11. Another card could turn this strong total into a lower hard total if the ace has to count as 1.";
      if (playerTotal < 17 && dealerCard <= 6)
        return "Another card could bust your hand. Against this low upcard, basic strategy prefers letting the dealer draw and risk busting.";
      return "Keep the made total. Another card adds bust risk, and basic strategy favors letting the dealer play out the hand.";
    case "double":
      return handKind === "soft"
        ? "The ace lets you take one card without busting. Against this upcard, basic strategy favors increasing the wager in exchange for taking only one more card."
        : "This matchup favors putting more behind one draw. Doubling increases the wager but commits you to exactly one more card.";
    case "split":
      return "Playing the pair as one total is less favorable in this matchup. Splitting gives each card its own hand, but puts a second wager in play.";
    case "surrender":
      return "This is a weak matchup. Late surrender gives up half the wager now rather than risking the entire wager by playing on.";
  }
}
