output "public_ip" {
  description = "Target of the domain's A record."
  value       = aws_eip.server.public_ip
}

output "github_variables" {
  description = "Set these as repository variables (Settings → Secrets and variables → Actions → Variables)."
  value = {
    AWS_REGION      = var.region
    AWS_DEPLOY_ROLE = aws_iam_role.deploy.arn
    AWS_INSTANCE_ID = aws_instance.server.id
  }
}

output "connect" {
  value = "aws ssm start-session --region ${var.region} --target ${aws_instance.server.id}"
}
