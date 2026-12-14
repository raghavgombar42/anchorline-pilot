// The 14 client families and their share of the $100,000 pilot. Each family owns a fixed
// percentage of the whole portfolio (like units in a pooled fund): its value is
// portfolio equity × share, so every trade's gain or loss is shared pro rata.
// The split is illustrative (the brief gives none): four larger, five mid, five smaller families.
// Names are fictional.
export const FAMILIES = [
  { id: 1, name: "Ramasamy family", contact: "S. Ramasamy", share_pct: 11 },
  { id: 2, name: "Natarajan family", contact: "Meena Natarajan", share_pct: 10 },
  { id: 3, name: "Subramaniam family", contact: "K. Subramaniam", share_pct: 10 },
  { id: 4, name: "Palaniswamy family", contact: "Arun Palaniswamy", share_pct: 9 },
  { id: 5, name: "Venkatesan family", contact: "Lakshmi Venkatesan", share_pct: 8 },
  { id: 6, name: "Sundaram family", contact: "R. Sundaram", share_pct: 7 },
  { id: 7, name: "Krishnan family", contact: "Divya Krishnan", share_pct: 7 },
  { id: 8, name: "Annamalai family", contact: "P. Annamalai", share_pct: 6 },
  { id: 9, name: "Chidambaram family", contact: "Vikram Chidambaram", share_pct: 6 },
  { id: 10, name: "Muthusamy family", contact: "G. Muthusamy", share_pct: 6 },
  { id: 11, name: "Shanmugam family", contact: "Priya Shanmugam", share_pct: 5 },
  { id: 12, name: "Ganesan family", contact: "T. Ganesan", share_pct: 5 },
  { id: 13, name: "Rajendran family", contact: "Anitha Rajendran", share_pct: 5 },
  { id: 14, name: "Balasubramanian family", contact: "N. Balasubramanian", share_pct: 5 },
] as const;
export const REPRESENTATIVE_FAMILY = 7;
