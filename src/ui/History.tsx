import { useEffect, useState } from "react";
import { listMovements, lotsById } from "../storage/stockRepo.ts";
import { listProducts } from "../storage/catalogRepo.ts";
import type { LotRow, MovementRow, ProductRow } from "../storage/db.ts";
import { MovementList } from "./MovementList.tsx";

export function History() {
  const [rows, setRows] = useState<MovementRow[] | null>(null);
  const [lots, setLots] = useState<Map<string, LotRow>>(new Map());
  const [products, setProducts] = useState<Map<string, ProductRow>>(new Map());
  useEffect(() => {
    void listMovements(undefined, 300).then(setRows);
    void lotsById().then(setLots);
    void listProducts(true).then((p) => setProducts(new Map(p.map((x) => [x.id, x]))));
  }, []);
  if (!rows) return <p className="muted">Caricamento…</p>;
  return <section className="card"><h2>Ultimi movimenti</h2><MovementList rows={rows} lots={lots} products={products} /></section>;
}
