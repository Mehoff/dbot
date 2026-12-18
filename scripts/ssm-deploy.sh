#!/bin/bash
# Runs in GitHub Actions: copies the compose files to the server and runs scripts/deploy.sh there.
# Usage: scripts/ssm-deploy.sh <instance id> <registry> <image tag>
set -euo pipefail
cd "$(dirname "$0")/.."

files=$(tar -cz docker-compose.prod.yml Caddyfile .env.prod.example scripts | base64 | tr -d '\n')
parameters=$(jq -n --arg files "$files" --arg registry "$2" --arg tag "$3" '{
  commands: [
    "set -eu",
    "mkdir -p /opt/hovorylka && cd /opt/hovorylka",
    "echo \($files) | base64 -d | tar -xz --no-same-owner",
    "scripts/deploy.sh \($registry) \($tag)"
  ],
  executionTimeout: ["900"]
}')
id=$(aws ssm send-command --instance-ids "$1" --document-name AWS-RunShellScript \
  --comment "Deploy ${3:0:7}" --parameters "$parameters" --query Command.CommandId --output text)
echo "SSM command $id"

status=Pending
while [[ $status =~ ^(Pending|InProgress|Delayed)$ ]]; do
  sleep 5
  # The invocation can take a moment to exist.
  status=$(aws ssm get-command-invocation --command-id "$id" --instance-id "$1" \
    --query Status --output text 2> /dev/null || echo Pending)
done
aws ssm get-command-invocation --command-id "$id" --instance-id "$1" \
  --query '[StandardOutputContent, StandardErrorContent]' --output text
echo "Deploy: $status"
[[ $status == Success ]]
