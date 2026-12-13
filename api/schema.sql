CREATE TABLE IF NOT EXISTS "__EFMigrationsHistory" (
    "MigrationId" character varying(150) NOT NULL,
    "ProductVersion" character varying(32) NOT NULL,
    CONSTRAINT "PK___EFMigrationsHistory" PRIMARY KEY ("MigrationId")
);

START TRANSACTION;

CREATE TABLE "Accounts" ("Id" text PRIMARY KEY,"Email" text NOT NULL,"Normal" text UNIQUE,"Hash" text,"Stamp" text);
CREATE TABLE "Entries" ("Owner" text REFERENCES "Accounts"("Id") ON DELETE CASCADE,"Id" text,"Kind" text NOT NULL,"Data" text NOT NULL,"Version" bigint NOT NULL,PRIMARY KEY("Owner","Id"));

INSERT INTO "__EFMigrationsHistory" ("MigrationId", "ProductVersion")
VALUES ('20261213000100_Initial', '8.0.11');

COMMIT;

START TRANSACTION;

ALTER TABLE "Accounts" ADD COLUMN "Verified" boolean NOT NULL DEFAULT FALSE, ADD COLUMN "ProviderKey" text UNIQUE;

INSERT INTO "__EFMigrationsHistory" ("MigrationId", "ProductVersion")
VALUES ('20261213000200_Providers', '8.0.11');

COMMIT;
