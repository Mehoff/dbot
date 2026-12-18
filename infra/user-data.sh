#!/bin/bash
# First boot only. Log: /var/log/cloud-init-output.log
set -eux

# 2 GB of RAM is enough to run everything; swap covers the peaks.
fallocate -l 2G /swapfile
chmod 600 /swapfile
mkswap /swapfile
swapon /swapfile
echo '/swapfile none swap sw 0 0' >> /etc/fstab

apt-get update
DEBIAN_FRONTEND=noninteractive apt-get install -y docker.io docker-compose-v2 amazon-ecr-credential-helper

# Docker logs into ECR by itself, with the instance's role.
mkdir -p /root/.docker
echo '{ "credHelpers": { "${registry}": "ecr-login" } }' > /root/.docker/config.json

mkdir -p /opt/hovorylka
chmod 700 /opt/hovorylka
