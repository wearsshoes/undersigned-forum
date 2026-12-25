#!/bin/bash
# Lets the forum's live site ask Google what became of its pages, without any key. Run it in Google Cloud Shell, signed in as the account the forum should belong to. Safe to run again.
# It makes one project and one account with no powers in it, and trusts Vercel's word that the site asking is the forum's. It costs nothing and needs no billing.
set -euo pipefail
TEAM=${VERCEL_TEAM:-rachels-projects-79ae16d7} SITE=${VERCEL_PROJECT:-integration-forum}
quiet() { local out; out=$("$@" 2>&1) || { echo "$out" >&2; return 1; }; }
again() { for i in 1 2 3 4 5 6; do quiet "$@" 2>/tmp/why && return; sleep 10; done; cat /tmp/why >&2; return 1; } # Google takes a while to notice what it just made

main() {
  echo "Signed in as $(gcloud config get-value account 2>/dev/null)"
  P=$(gcloud projects list --filter="projectId:undersigned-search-* AND lifecycleState:ACTIVE" --format="value(projectId)" --limit=1)
  if [ -z "$P" ]; then P=undersigned-search-$(od -An -N3 -tx1 /dev/urandom | tr -d ' \n'); echo "Making the project $P"; quiet gcloud projects create "$P" --name="Undersigned search" --quiet; else echo "Using the project $P"; fi
  N=$(gcloud projects describe "$P" --format="value(projectNumber)") A=search@$P.iam.gserviceaccount.com
  echo "Switching on what it needs (about a minute)"; again gcloud services enable iam.googleapis.com iamcredentials.googleapis.com sts.googleapis.com searchconsole.googleapis.com siteverification.googleapis.com --project="$P" --quiet
  echo "Making the account"; gcloud iam service-accounts describe "$A" --project="$P" >/dev/null 2>&1 || again gcloud iam service-accounts create search --display-name="Undersigned search" --project="$P" --quiet
  echo "Trusting the forum's live site at Vercel"
  gcloud iam workload-identity-pools describe vercel --location=global --project="$P" >/dev/null 2>&1 || again gcloud iam workload-identity-pools create vercel --location=global --display-name=Vercel --project="$P" --quiet
  local how=update-oidc; gcloud iam workload-identity-pools providers describe vercel --workload-identity-pool=vercel --location=global --project="$P" >/dev/null 2>&1 || how=create-oidc
  again gcloud iam workload-identity-pools providers $how vercel --workload-identity-pool=vercel --location=global --issuer-uri="https://oidc.vercel.com/$TEAM" --attribute-mapping="google.subject=assertion.sub" --attribute-condition="assertion.sub == 'owner:$TEAM:project:$SITE:environment:production'" --project="$P" --quiet
  again gcloud iam service-accounts add-iam-policy-binding "$A" --role=roles/iam.workloadIdentityUser --member="principal://iam.googleapis.com/projects/$N/locations/global/workloadIdentityPools/vercel/subject/owner:$TEAM:project:$SITE:environment:production" --project="$P" --quiet
  printf '\nDone. This line is not a secret. Put it in Vercel as GOOGLE_ACCOUNT, or give it to Claude:\n\n%s %s\n\n' "$N" "$A"
}
main # last, so that a download cut short runs nothing
