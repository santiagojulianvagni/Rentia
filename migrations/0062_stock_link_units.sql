-- Combos y packs: un vínculo de stock ahora dice cuántas unidades usa. meli_variant_id es lo que se vende
-- (publicación, pack o combo) y store_variant_id, el producto del que sale; units, cuántos usa cada uno
-- (un pack x4 usa 4). Un combo con varios productos tiene un vínculo por producto. Los de antes usan 1.
ALTER TABLE stock_links ADD COLUMN IF NOT EXISTS units INTEGER NOT NULL DEFAULT 1 CHECK (units BETWEEN 1 AND 1000);
