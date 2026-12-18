variable "region" {
  type    = string
  default = "eu-central-1"
}

variable "instance_type" {
  description = "ARM (t4g): the AMI and the images are arm64."
  type        = string
  default     = "t4g.small"
}

variable "github_repository" {
  description = "Repository as it appears in GitHub's OIDC subject. Repositories created after July 2026 include the numeric owner and repository ids."
  type        = string
  default     = "Mehoff@44639162/dbot@1428752270"
}

variable "monthly_budget_usd" {
  type    = string
  default = "25"
}

variable "alert_email" {
  description = "Gets the budget alerts."
  type        = string
}
