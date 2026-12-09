#!/usr/bin/env bash
# Non-interactive Forge deploy for Decision Ledger.
# Auth: the Forge CLI reads FORGE_EMAIL and FORGE_API_TOKEN when you are not logged in
# (its own error message says: "set the FORGE_EMAIL and FORGE_API_TOKEN environment variables").
# The token comes from ATLASSIAN_API_TOKEN and is never printed.
#
#   ATLASSIAN_API_TOKEN=... ./scripts/deploy.sh [step...]
#   steps: check | lint | register | provision | deploy | install | all   (default: all)
set -euo pipefail
cd "$(dirname "$0")/.."

export PATH="$HOME/.npm-global/bin:$PATH"
: "${ATLASSIAN_API_TOKEN:?ATLASSIAN_API_TOKEN is not set}"
export FORGE_EMAIL="${FORGE_EMAIL:-boeilosan@naver.com}"
export FORGE_API_TOKEN="$ATLASSIAN_API_TOKEN"
export CI=1

# Keep the token out of logs even if a command echoes its environment or arguments.
run() { "$@" 2>&1 | sed -e "s/${FORGE_API_TOKEN//\//\\/}/***/g"; return "${PIPESTATUS[0]}"; }

has_real_app_id() { ! grep -q 'app/00000000-0000-0000-0000-000000000000' manifest.yml; }

step_check()     { npm test --silent && npm run -s check-manifest; }
step_lint()      { run forge lint --non-interactive; }
step_register()  {
  if has_real_app_id; then echo "manifest.yml already has an app id, skipping register."; return; fi
  # A Developer Space is required first (free): forge developer-spaces create <name> --non-interactive
  # then pass its id: DEV_SPACE_ID=<id> ./scripts/deploy.sh register
  run forge register decision-ledger --non-interactive --accept-terms -s "${DEV_SPACE_ID:?set DEV_SPACE_ID}"
}
step_provision() { run forge site provision --non-interactive; }
step_deploy()    { run forge deploy --non-interactive -e development; }
step_install()   {
  # Installs onto the provisioned demo site. (--demo-site is not what we used; we passed --site <demo>.atlassian.net.) Use FORGE_SITE=<name>.atlassian.net to target another site.
  if [ -n "${FORGE_SITE:-}" ]; then
    run forge install --non-interactive -e development --product Jira --site "$FORGE_SITE" --confirm-scopes
  else
    run forge install --non-interactive -e development --product Jira --demo-site --confirm-scopes
  fi
}

steps=("$@"); [ ${#steps[@]} -eq 0 ] && steps=(all)
for s in "${steps[@]}"; do
  case "$s" in
    all) step_check; step_lint; step_register; step_deploy; step_provision; step_install ;;
    check) step_check ;; lint) step_lint ;; register) step_register ;;
    provision) step_provision ;; deploy) step_deploy ;; install) step_install ;;
    *) echo "unknown step: $s" >&2; exit 2 ;;
  esac
done
echo "done."
