import Papa from 'papaparse';

/**
 * Normalizes text to help match column names flexibly
 */
function normalizeKey(str) {
  if (!str) return '';
  return str.toLowerCase().replace(/[^a-z0-9]/g, '');
}

/**
 * Extracts Google Drive File ID and returns a direct image link
 */
export function formatImageUrl(url) {
  if (!url || typeof url !== 'string') return '';
  const trimmed = url.trim();
  if (!trimmed) return '';

  // Check if it's already a direct web image or base64
  if (trimmed.startsWith('data:image/') || trimmed.match(/\.(jpeg|jpg|gif|png|webp|svg)(\?.*)?$/i)) {
    return trimmed;
  }

  // Google Drive patterns:
  // 1. /file/d/{id}/view
  // 2. id={id}
  // 3. /d/{id}
  const driveFileMatch = trimmed.match(/\/file\/d\/([a-zA-Z0-9_-]+)/);
  if (driveFileMatch && driveFileMatch[1]) {
    return `https://drive.google.com/thumbnail?id=${driveFileMatch[1]}&sz=w1000`;
  }

  const driveIdParamMatch = trimmed.match(/[?&]id=([a-zA-Z0-9_-]+)/);
  if (driveIdParamMatch && driveIdParamMatch[1]) {
    return `https://drive.google.com/thumbnail?id=${driveIdParamMatch[1]}&sz=w1000`;
  }

  const driveShortMatch = trimmed.match(/drive\.google\.com\/uc\?export=view&id=([a-zA-Z0-9_-]+)/);
  if (driveShortMatch && driveShortMatch[1]) {
    return `https://drive.google.com/thumbnail?id=${driveShortMatch[1]}&sz=w1000`;
  }

  return trimmed;
}

/**
 * Formats raw AIUB ID into standard XX-XXXXX-X format if digits match
 */
export function formatStudentId(rawId) {
  if (!rawId) return '';
  const cleaned = String(rawId).trim();
  
  // Already in xx-xxxxx-x format
  if (/^\d{2}-\d{5}-\d{1}$/.test(cleaned)) {
    return cleaned;
  }

  // If only digits e.g. 24593123 (8 digits)
  const digitsOnly = cleaned.replace(/\D/g, '');
  if (digitsOnly.length === 8) {
    return `${digitsOnly.slice(0, 2)}-${digitsOnly.slice(2, 7)}-${digitsOnly.slice(7, 8)}`;
  }

  return cleaned;
}

/**
 * Column mapping definitions matching both Updated.csv and Form Content - Sheet1.csv
 */
const FIELD_MAPPINGS = {
  submissionId: ['submissionid', 'subid', 'submission_id'],
  submissionTime: ['submissiontime', 'timestamp', 'time', 'date'],
  firstName: ['firstnameaiubformat', 'nameaiubformatfirst', 'firstname', 'first'],
  lastName: ['lastnameaiubformat', 'nameaiubformatlast', 'lastname', 'last'],
  fullName: [
    'nameaiubformatfirstnamelast',
    'nameaiubformatfirstnamenameaiubformatlast',
    'fullname',
    'name',
    'applicantname'
  ],
  id: ['id', 'studentid', 'student_id', 'aiubid'],
  department: ['department', 'dept', 'program'],
  creditsCompleted: ['creditscompleted', 'completedcredits', 'credits'],
  cgpa: ['cgpa', 'gpa'],
  dateOfBirth: ['dateofbirth', 'dob', 'birthdate'],
  bloodGroup: ['bloodgroup', 'blood_group', 'bg'],
  email: ['emailaddress', 'email', 'mail'],
  contactNumber: ['contactnumber', 'contact', 'phone', 'phonenumber', 'mobile'],
  image: ['yourimage', 'image', 'photo', 'picture', 'photourl', 'profilepicture'],
  facebook: ['facebookprofileurl', 'facebook', 'facebookurl', 'fb'],
  linkedin: ['linkedinprofileurloptional', 'linkedinprofileurl', 'linkedin', 'linkedinurl'],
  portfolio: ['portfoliolinkoptional', 'portfoliolink', 'portfolio', 'portfoliourl', 'github', 'website'],
  otherClubs: ['areyouinvolvedinotherclubsofaiub', 'otherclubs', 'involvedinotherclubs', 'clubinvolvement'],
  skills: ['skills', 'technicalskills', 'skillset'],
  experience: ['experience', 'workexperience', 'perexperience'],
  firstChoice: ['interestedfieldfirstchoice', 'interestedfieldsfirstchoice', 'firstchoice', 'fieldfirstchoice', 'interestedfield1'],
  secondChoice: ['interestedfieldsecondchoice', 'interestedfieldssecondchoice', 'secondchoice', 'fieldsecondchoice', 'interestedfield2'],
  showcaseSkill: [
    'ifyouaregivenoneminutetoshowcaseoneofyourskillsoranythingwhatwouldyoudo',
    'ifyouaregivenoneminutetoshowcaseoneofyoursooranythingwhatwouldyoudo',
    'ifyouaregivenoneminutetoshowcaseoneofyourskilloranythingwhatwouldyoudo',
    'showcaseskill',
    'oneminuteshowcase',
    'showcase'
  ],
  whyJoin: ['whydoyouwanttojoinaiubcomputerclub', 'whyjoin', 'whydoyouwanttojoin', 'motivation', 'statementofpurpose']
};

/**
 * Finds matching column value in row using normalized header lookup
 */
function findValue(row, normalizedRowMap, aliases) {
  for (const alias of aliases) {
    if (normalizedRowMap[alias] !== undefined) {
      const originalKey = normalizedRowMap[alias];
      const val = row[originalKey];
      if (val !== undefined && val !== null) {
        return String(val).trim();
      }
    }
  }
  return '';
}

// Some applicants enter a placeholder when they do not have a last name.
// Treat those values as empty so they do not become part of the displayed name.
function normalizeLastName(value) {
  const normalized = String(value || '').trim();
  return /^(?:do\s*n['’]?t|does\s*n['’]?t|do\s*not)\s+have$/i.test(normalized)
    ? ''
    : normalized;
}

/**
 * Checks if a row is a valid applicant
 */
function isValidApplicant(item) {
  if (!item.id && !item.fullName && !item.firstName) return false;
  
  const idLower = (item.id || '').toLowerCase();
  if (idLower.includes('deadline') || idLower.includes('total') || idLower.includes('submission')) {
    return false;
  }

  // Must have an ID or valid student details
  return Boolean(item.id || (item.fullName && item.email));
}

/**
 * Parse CSV string or File using PapaParse
 */
export function parseApplicantsCsv(csvData) {
  return new Promise((resolve, reject) => {
    Papa.parse(csvData, {
      header: true,
      skipEmptyLines: 'greedy',
      dynamicTyping: false,
      transformHeader: (header) => header.trim(),
      complete: (results) => {
        try {
          if (!results.data || results.data.length === 0) {
            resolve([]);
            return;
          }

          // Build a normalized lookup map of the actual headers
          const firstRow = results.data[0];
          const normalizedRowMap = {};
          Object.keys(firstRow).forEach((origKey) => {
            normalizedRowMap[normalizeKey(origKey)] = origKey;
          });

          const parsedApplicants = [];

          results.data.forEach((row, index) => {
            const rawId = findValue(row, normalizedRowMap, FIELD_MAPPINGS.id);
            const formattedId = formatStudentId(rawId);

            const firstName = findValue(row, normalizedRowMap, FIELD_MAPPINGS.firstName);
            const lastName = normalizeLastName(
              findValue(row, normalizedRowMap, FIELD_MAPPINGS.lastName)
            );
            let fullName = findValue(row, normalizedRowMap, FIELD_MAPPINGS.fullName);

            if (!fullName && (firstName || lastName)) {
              fullName = [firstName, lastName].filter(Boolean).join(' ').trim();
            }

            const rawImage = findValue(row, normalizedRowMap, FIELD_MAPPINGS.image);
            
            // Flexible match for showcase skill if header varies slightly
            let rawShowcase = findValue(row, normalizedRowMap, FIELD_MAPPINGS.showcaseSkill);
            if (!rawShowcase) {
              const matchedKey = Object.keys(row).find(k => k.toLowerCase().includes('one minute'));
              if (matchedKey) rawShowcase = row[matchedKey];
            }

            // Flexible match for why join
            let rawWhyJoin = findValue(row, normalizedRowMap, FIELD_MAPPINGS.whyJoin);
            if (!rawWhyJoin) {
              const matchedKey = Object.keys(row).find(k => k.toLowerCase().includes('why do you want'));
              if (matchedKey) rawWhyJoin = row[matchedKey];
            }

            const submissionId = findValue(row, normalizedRowMap, FIELD_MAPPINGS.submissionId);
            const submissionTime = findValue(row, normalizedRowMap, FIELD_MAPPINGS.submissionTime);

            const applicant = {
              _index: index + 1,
              submissionId: submissionId || String(index + 1),
              submissionTime: submissionTime || '',
              id: formattedId || rawId,
              rawId: rawId,
              firstName: firstName,
              lastName: lastName,
              fullName: fullName || `${firstName} ${lastName}`.trim() || 'Anonymous Applicant',
              department: findValue(row, normalizedRowMap, FIELD_MAPPINGS.department) || 'N/A',
              creditsCompleted: findValue(row, normalizedRowMap, FIELD_MAPPINGS.creditsCompleted) || '0',
              cgpa: findValue(row, normalizedRowMap, FIELD_MAPPINGS.cgpa) || 'N/A',
              dateOfBirth: findValue(row, normalizedRowMap, FIELD_MAPPINGS.dateOfBirth) || 'N/A',
              bloodGroup: findValue(row, normalizedRowMap, FIELD_MAPPINGS.bloodGroup) || 'N/A',
              email: findValue(row, normalizedRowMap, FIELD_MAPPINGS.email) || '',
              contactNumber: findValue(row, normalizedRowMap, FIELD_MAPPINGS.contactNumber) || '',
              imageUrl: formatImageUrl(rawImage),
              rawImageUrl: rawImage,
              facebookUrl: findValue(row, normalizedRowMap, FIELD_MAPPINGS.facebook),
              linkedinUrl: findValue(row, normalizedRowMap, FIELD_MAPPINGS.linkedin),
              portfolioUrl: findValue(row, normalizedRowMap, FIELD_MAPPINGS.portfolio),
              otherClubs: findValue(row, normalizedRowMap, FIELD_MAPPINGS.otherClubs) || 'None',
              skills: findValue(row, normalizedRowMap, FIELD_MAPPINGS.skills) || 'Not specified',
              experience: findValue(row, normalizedRowMap, FIELD_MAPPINGS.experience) || 'None',
              firstChoice: findValue(row, normalizedRowMap, FIELD_MAPPINGS.firstChoice) || 'General',
              secondChoice: findValue(row, normalizedRowMap, FIELD_MAPPINGS.secondChoice) || 'General',
              showcaseSkill: rawShowcase ? String(rawShowcase).trim() : 'Not provided',
              whyJoin: rawWhyJoin ? String(rawWhyJoin).trim() : 'Not provided',
              _raw: row
            };

            if (isValidApplicant(applicant)) {
              parsedApplicants.push(applicant);
            }
          });

          resolve(parsedApplicants);
        } catch (err) {
          reject(err);
        }
      },
      error: (error) => {
        reject(error);
      }
    });
  });
}
