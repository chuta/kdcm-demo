"use client";
// Record a delivery note (D48): a cooperative delivers a lot of any configured product to a
// licensed warehouse. Categories and grades come from configuration, so a new commodity appears here
// as soon as it is added in Exchange admin.
import { useState } from "react";
import { Button, useCommand } from "./client";

export interface DeliveryProduct { categoryId: string; label: string; unit: string; grades: string[] }

export function DeliveryForm({ products, warehouses, nextLotId, region }: { products: DeliveryProduct[]; warehouses: { id: string; name: string }[]; nextLotId: string; region?: string }) {
  const { run, busy } = useCommand();
  const [categoryId, setCategoryId] = useState(products[0]?.categoryId ?? "");
  const product = products.find((p) => p.categoryId === categoryId);
  const [grade, setGrade] = useState(product?.grades[0] ?? "");
  const [bags, setBags] = useState("");
  const [lotId, setLotId] = useState(nextLotId);
  const [where, setWhere] = useState(region ?? "");
  const [factory, setFactory] = useState("");
  const [warehouseId, setWarehouseId] = useState(warehouses[0]?.id ?? "");

  return (
    <form
      className="flex flex-wrap items-end gap-3"
      data-testid="delivery-form"
      onSubmit={async (e) => {
        e.preventDefault();
        const r = await run("lot.deliver", { lotId: lotId.trim().toUpperCase(), categoryId, grade, bags: Number(bags), region: where, factory, warehouseId }, `${lotId} delivered. The warehouse records intake next.`);
        if (r.ok) { setBags(""); setFactory(""); setLotId(lotId.replace(/(\d+)$/, (n) => String(Number(n) + 1).padStart(n.length, "0"))); }
      }}
    >
      <F label="Lot ID"><input value={lotId} onChange={(e) => setLotId(e.target.value)} className="w-28" data-testid="delivery-lot" required /></F>
      <F label="Product">
        <select value={categoryId} data-testid="delivery-product" onChange={(e) => { setCategoryId(e.target.value); setGrade(products.find((p) => p.categoryId === e.target.value)?.grades[0] ?? ""); }}>
          {products.map((p) => <option key={p.categoryId} value={p.categoryId}>{p.label}</option>)}
        </select>
      </F>
      <F label="Grade">
        <select value={grade} onChange={(e) => setGrade(e.target.value)} data-testid="delivery-grade">
          {product?.grades.map((g) => <option key={g} value={g}>{g}</option>)}
        </select>
      </F>
      <F label={`Quantity (${product?.unit ?? "bags"})`}><input type="number" min={1} value={bags} onChange={(e) => setBags(e.target.value)} className="w-28" data-testid="delivery-bags" required /></F>
      <F label="Region"><input value={where} onChange={(e) => setWhere(e.target.value)} className="w-32" required /></F>
      <F label="Factory or collection centre"><input value={factory} onChange={(e) => setFactory(e.target.value)} className="w-48" data-testid="delivery-factory" required /></F>
      <F label="Warehouse">
        <select value={warehouseId} onChange={(e) => setWarehouseId(e.target.value)}>
          {warehouses.map((w) => <option key={w.id} value={w.id}>{w.name}</option>)}
        </select>
      </F>
      <Button kind="primary" disabled={busy} data-testid="delivery-submit">{busy ? "Working…" : "Record delivery"}</Button>
    </form>
  );
}

function F({ label, children }: { label: string; children: React.ReactNode }) {
  return <div className="flex flex-col gap-1"><label>{label}</label>{children}</div>;
}
