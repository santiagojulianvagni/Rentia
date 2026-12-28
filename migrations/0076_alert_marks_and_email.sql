-- «Ya lo hice» y «Recordámelo en 7 días» guardan hasta cuándo ("done:2027-01-04").
ALTER TABLE alert_reads DROP CONSTRAINT IF EXISTS alert_reads_state_check;
ALTER TABLE alert_reads ADD CONSTRAINT alert_reads_state_check CHECK (state IN ('seen','dismissed') OR state ~ '^(snoozed|done):[0-9]{4}-[0-9]{2}-[0-9]{2}$');
-- El mail de cosas urgentes empieza a existir: arranca apagado para todos, cada tienda lo prende.
UPDATE alert_settings SET alert_email=FALSE WHERE alert_email=TRUE;
