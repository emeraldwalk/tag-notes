-- Editing an Inbox entry's text: my correction is kept beside the words as captured, which stay verbatim. Parsing and
-- Make Note use the correction when there is one.
ALTER TABLE raw_entries ADD COLUMN edited_text TEXT;
