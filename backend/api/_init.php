<?php
// Server layout (see docs/DEPLOYMENT.md):
//   .../recportal/public/api/   <- this folder (web root of recportal.aiubcc.org)
//   .../recportal/private/      <- bootstrap.php + config.php (web access denied)
require_once dirname(__DIR__, 2) . '/private/bootstrap.php';
