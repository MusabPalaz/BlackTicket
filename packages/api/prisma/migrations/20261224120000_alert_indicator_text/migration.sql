-- Lets the alert queue be searched by indicator. The API writes the column when
-- an alert arrives, in the normalised form indicators are compared in.
ALTER TABLE "alert" ADD COLUMN "indicatorText" TEXT NOT NULL DEFAULT '';

-- Alerts already here: lower case and the common defanged spellings, which is
-- as close as SQL gets to that form. The rest of it only matters for rare values
-- such as internationalised domains.
UPDATE "alert" AS a
SET "indicatorText" = found.text
FROM (
  SELECT
    "alert"."id",
    string_agg(
      DISTINCT lower(
        regexp_replace(
          regexp_replace(trim(item ->> 'value'), '\[\.\]|\(\.\)|\{\.\}', '.', 'g'),
          '^hxxp', 'http', 'i'
        )
      ),
      E'\n'
    ) AS text
  FROM "alert"
  CROSS JOIN LATERAL jsonb_array_elements(
    CASE WHEN jsonb_typeof("alert"."observables") = 'array' THEN "alert"."observables" ELSE '[]' END
  ) AS item
  WHERE item ->> 'value' IS NOT NULL
  GROUP BY "alert"."id"
) AS found
WHERE a."id" = found."id";
