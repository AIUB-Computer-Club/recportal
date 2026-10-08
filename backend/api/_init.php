<?php
// The ONLY file to edit when the private folder lives somewhere else.
// Default layout on cPanel:
//   /home/<user>/recruitment.aiubcc.org/      <- web root (this api/ folder is inside it)
//   /home/<user>/recruitment_private/         <- bootstrap.php + config.php
require_once dirname(__DIR__, 2) . '/recruitment_private/bootstrap.php';
