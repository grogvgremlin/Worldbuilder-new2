// Folding sections on every card: an item's, a link's, a kind of item's, a link kind's (owner, 30 Nov:
// "collapse all / open all … default it to closed. This is all kinds"). Each section starts folded and
// remembers being opened while the app is open; Fold all / Open all at the top sets every section of
// that sort of card at once.
import { Locked } from "./card-edit";
import { useState, type ReactNode } from "react";
import { recalled, rememberAll, useRemembered } from "./remembered";

export type Card = "item" | "link" | "thing-kind" | "link-kind" | "feature" | "model" | "event" | "event-template" | "field-package";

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
// `startOpen`: open while it's being set up (a new kind's fields, owner 1 Dec), whatever was remembered.
// `locked` (Edit, then Save or Cancel: card-edit.tsx): its contents read-only until Edit.
export function CardFold({ card, id, title, big, show = true, startOpen, locked, children }: { card: Card; id: string; title: ReactNode; big?: boolean; show?: boolean; startOpen?: boolean; locked?: boolean; children: ReactNode }) {
  const key = `card-fold|${card}|${id}`;
  const [kept, setOpen] = useRemembered(key, recalled(key, `card-fold|${card}|`, false));
  const [forced, setForced] = useState(!!startOpen);
  const open = forced || kept;
  if (!show) return null;
  return (
    <details className={big ? "item-fold big" : "item-fold"} open={open} onToggle={(e) => { if (e.target !== e.currentTarget) return; const now = (e.target as HTMLDetailsElement).open; if (!now) setForced(false); setOpen(now); }}>
      <summary>{title}</summary>
      <div className="item-fold-body">{locked === undefined ? children : <Locked editing={!locked}>{children}</Locked>}</div>
    </details>
  );
}
