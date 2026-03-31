/*
  Warnings:

  - Made the column `maxContributionCap` on table `Campaign` required. This step will fail if there are existing NULL values in that column.

*/
-- AlterTable
ALTER TABLE "Campaign" ADD COLUMN     "deadline" TIMESTAMP(3),
ALTER COLUMN "maxContributionCap" SET NOT NULL;
