// Folding sections on every card: an item's, a link's, a kind of item's, a link kind's (owner, 30 Nov:
// "collapse all / open all … default it to closed. This is all kinds"). Each section starts folded and
// remembers being opened while the app is open; Fold all / Open all at the top sets every section of
// that sort of card at once.
import { useState, type ReactNode } from "react";
import { recalled, rememberAll, useRemembered } from "./remembered";

export type Card = "item" | "link" | "thing-kind" | "link-kind";

// Fold all · Open all for one sort of card; `epoch` goes on the card's key so its sections redraw.
export function useCardFolds(card: Card) {
  const [epoch, setEpoch] = useState(0);
  const press = (open: boolean) => (rememberAll(`card-fold|${card}|`, open), setEpoch((n) => n + 1));
  return {
    epoch,
    controls: (
      <span className="fold-all">
        <button className="link" onClick={() => press(false)}>Fold all</button> · <button className="link" onClick={() => press(true)}>Open all</button>
      </span>
    ),
  };
}

// A section that folds. `big`: one of the item card's two outer groups. `show` false: not drawn at all.
export function CardFold({ card, id, title, big, show = true, children }: { card: Card; id: string; title: ReactNode; big?: boolean; show?: boolean; children: ReactNode }) {
  const key = `card-fold|${card}|${id}`;
  const [open, setOpen] = useRemembered(key, recalled(key, `card-fold|${card}|`, false));
  if (!show) return null;
  return (
    <details className={big ? "item-fold big" : "item-fold"} open={open} onToggle={(e) => e.target === e.currentTarget && setOpen((e.target as HTMLDetailsElement).open)}>
      <summary>{title}</summary>
      <div className="item-fold-body">{children}</div>
    </details>
  );
}
