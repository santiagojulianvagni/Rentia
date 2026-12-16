-- Permisos del equipo por área (ventas, publicidad, productos, finanzas, facturación,
-- configuración y equipo): "none", "view" o "edit". Una fila por persona de la tienda; las
-- invitaciones se guardan por email y pasan a la persona cuando entra por primera vez.
-- Sin fila se mantiene lo de siempre: administrador = todo, miembro = ver todo.
CREATE TABLE IF NOT EXISTS team_permissions (
  user_id TEXT NOT NULL REFERENCES accounts(user_id) ON DELETE CASCADE,
  member_key TEXT NOT NULL,                 -- id de Clerk de la persona, o "email:<correo>" si es una invitación
  permissions JSONB NOT NULL,
  updated_at TEXT NOT NULL,
  updated_by TEXT,
  PRIMARY KEY(user_id, member_key)
);
