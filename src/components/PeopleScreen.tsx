import React, { useEffect, useMemo, useState } from 'react';
import {
  Search,
  ArrowRight,
  ShieldAlert,
  ShieldCheck,
  Archive,
  ArchiveRestore,
  Edit3,
  Briefcase,
  FileText,
  UserPlus,
  X,
  LogOut,
  ChevronDown,
  ChevronUp,
  CheckCircle2,
  AlertTriangle,
  ArrowUp,
  ArrowDown,
  Trash2,
  Info,
} from 'lucide-react';
import {
  ApplicationCategory,
  ApplicationRecord,
  AuditLogRecord,
  DocsMode,
  DocsModeAction,
  EmploymentPeriodRecord,
  GenderType,
  MaritalStatusType,
  MilitaryStatusType,
  PersonMissingInfo,
  PersonRecord,
  PrintexDatabase,
  ReligionType,
} from '../types/hr';
import {
  applicableDocumentItems,
  formatIdentityDisplay,
  generateId,
  getTodayISO,
  normalizeMaritalForGender,
  normalizeReligionForGender,
  parseEgyptianNationalId,
  pickGendered,
  religionBase,
  resolveMaritalOptions,
  resolveReligionOptions,
  validateNationalId,
  validateOptionalStation,
  validatePassport,
  validatePhone,
} from '../utils/validation';
import {
  deriveGenderFromEgyptianId,
  displayStatus,
  formatDateDDMMYYYY,
  isMilitaryRequired,
  resolveMilitaryStatusDisplay,
  resolvePersonGender,
} from '../utils/printFormatters';
import {
  getApplicableDocItemsByNationality,
  storageService,
} from '../services/storageService';
import {
  COUNTRY_OPTIONS,
  MAX_COUNTRY_LENGTH,
  OTHER_COUNTRY_VALUE,
  resolveCountryFormState,
  sanitizeCountryInput,
} from '../utils/countryOptions';
import { resolveEnglishName } from '../utils/nameDictionary';
import {
  applyQuickCompletePerson,
  endPeriod,
  findTrashedItemsByEmployeeCode,
  getPersonMissingFields,
  listMissingDocsWorkers,
  personUnderPracticalTest,
  softDeleteApplication,
  softDeletePerson,
} from '../services/hrOperations';
import { ApplicationWorkflowPanel } from './ApplicationWorkflowPanel';
import {
  ApplicationDocsCard,
  normalizeDocumentsChecklist,
  resolveDocsMode,
} from './DocumentsEditor';
import { ApplicationEditModal } from './ApplicationEditModal';
import { DocsReturnModal } from './DocsReturnAcknowledgment';
import { PrintActionBar } from './forms/PrintActionBar';
import { DeleteConfirmationModal } from './TrashSection';
import { AR } from '../strings/ar';

export { resolveDocsMode };

export type PeopleFilter =
  | 'all'
  | 'active'
  | 'missing_docs'
  | 'new_apps'
  | 'approved_apps'
  | 'returning'
  | 'banned'
  | 'archived';

interface PeopleScreenProps {
  db: PrintexDatabase;
  isReadOnly: boolean;
  selectedPersonId: string | null;
  onSelectPerson: (personId: string | null) => void;
  onCommitDatabase: (nextDb: PrintexDatabase) => Promise<void>;
  onNavigateToNewHiring: () => void;
  initialDocsMode?: DocsMode;
  initialFilter?: PeopleFilter;
}

function getAppBadgeClass(status: ApplicationRecord['status']): string {
  switch (status) {
    case 'باشر':
      return 'bg-emerald-50 text-emerald-800 border-emerald-200';
    case 'معتمد':
      return 'bg-sky-50 text-[#14476B] border-sky-200';
    case 'مرفوض':
      return 'bg-red-50 text-red-800 border-red-200';
    case 'لم يحضر':
      return 'bg-amber-50 text-amber-800 border-amber-200';
    default:
      return 'bg-slate-100 text-slate-800 border-slate-200';
  }
}

export type PeopleSortKey = 'name' | 'code' | 'regDate' | 'startDate';
export type SortDirection = 'asc' | 'desc';

export interface PersonSortMetrics {
  person: PersonRecord;
  employeeCode: number | null;
  earliestRegDate: string | null;
  latestStartDate: string | null;
  activePeriod: EmploymentPeriodRecord | undefined;
  latestPeriod: EmploymentPeriodRecord | undefined;
  latestApp: ApplicationRecord | undefined;
}

const ARABIC_COLLATOR = new Intl.Collator('ar');

export function parseValidISODate(raw?: string | null): string | null {
  const clean = typeof raw === 'string' ? raw.trim() : '';
  if (!/^\d{4}-\d{2}-\d{2}$/.test(clean)) return null;
  const [yStr, mStr, dStr] = clean.split('-');
  const y = Number(yStr);
  const m = Number(mStr);
  const d = Number(dStr);
  const dt = new Date(Date.UTC(y, m - 1, d));
  if (
    dt.getUTCFullYear() !== y ||
    dt.getUTCMonth() + 1 !== m ||
    dt.getUTCDate() !== d
  ) {
    return null;
  }
  return clean;
}

export function extractPersonSortMetrics(
  person: PersonRecord,
  personPeriods: EmploymentPeriodRecord[],
  personApps: ApplicationRecord[]
): PersonSortMetrics {
  const activePeriod = personPeriods.find((p) => p.status === 'نشط');
  const latestPeriod = [...personPeriods].sort((a, b) =>
    (b.actualStartDate || '').localeCompare(a.actualStartDate || '')
  )[0];
  const latestApp = [...personApps].sort((a, b) =>
    (b.registrationDate || '').localeCompare(a.registrationDate || '')
  )[0];

  const codeSource = activePeriod || latestPeriod;
  const employeeCode =
    codeSource && Number.isFinite(codeSource.employeeCode)
      ? codeSource.employeeCode
      : null;

  let earliestRegDate: string | null = null;
  for (const app of personApps) {
    const valid = parseValidISODate(app.registrationDate);
    if (!valid) continue;
    if (earliestRegDate === null || valid < earliestRegDate) {
      earliestRegDate = valid;
    }
  }

  let latestStartDate: string | null = null;
  for (const period of personPeriods) {
    if (period.startDateUnknown) continue;
    const valid = parseValidISODate(period.actualStartDate);
    if (!valid) continue;
    if (latestStartDate === null || valid > latestStartDate) {
      latestStartDate = valid;
    }
  }

  return {
    person,
    employeeCode,
    earliestRegDate,
    latestStartDate,
    activePeriod,
    latestPeriod,
    latestApp,
  };
}

function compareNullableStrings(
  a: string | null,
  b: string | null,
  dir: SortDirection,
  compareNonNull: (x: string, y: string) => number
): number {
  if (a === null && b === null) return 0;
  if (a === null) return 1;
  if (b === null) return -1;
  const cmp = compareNonNull(a, b);
  return dir === 'asc' ? cmp : -cmp;
}

function compareNullableNumbers(
  a: number | null,
  b: number | null,
  dir: SortDirection
): number {
  if (a === null && b === null) return 0;
  if (a === null) return 1;
  if (b === null) return -1;
  const cmp = a - b;
  return dir === 'asc' ? cmp : -cmp;
}

export function comparePersonSortMetrics(
  a: PersonSortMetrics,
  b: PersonSortMetrics,
  sortKey: PeopleSortKey,
  sortDir: SortDirection
): number {
  let primary = 0;

  if (sortKey === 'name') {
    const aName = (a.person.fullNameAr || '').trim() || null;
    const bName = (b.person.fullNameAr || '').trim() || null;
    primary = compareNullableStrings(aName, bName, sortDir, (x, y) =>
      ARABIC_COLLATOR.compare(x, y)
    );
  } else if (sortKey === 'code') {
    primary = compareNullableNumbers(a.employeeCode, b.employeeCode, sortDir);
  } else if (sortKey === 'regDate') {
    primary = compareNullableStrings(
      a.earliestRegDate,
      b.earliestRegDate,
      sortDir,
      (x, y) => (x < y ? -1 : x > y ? 1 : 0)
    );
  } else if (sortKey === 'startDate') {
    primary = compareNullableStrings(
      a.latestStartDate,
      b.latestStartDate,
      sortDir,
      (x, y) => (x < y ? -1 : x > y ? 1 : 0)
    );
  }

  if (primary !== 0) return primary;

  // Fixed ascending tie-breaker chain: code -> name -> id (nulls always last)
  const tieCode = compareNullableNumbers(a.employeeCode, b.employeeCode, 'asc');
  if (tieCode !== 0) return tieCode;

  const aName = (a.person.fullNameAr || '').trim() || null;
  const bName = (b.person.fullNameAr || '').trim() || null;
  const tieName = compareNullableStrings(aName, bName, 'asc', (x, y) =>
    ARABIC_COLLATOR.compare(x, y)
  );
  if (tieName !== 0) return tieName;

  return a.person.id < b.person.id ? -1 : a.person.id > b.person.id ? 1 : 0;
}

export const PeopleScreen: React.FC<PeopleScreenProps> = ({
  db,
  isReadOnly,
  selectedPersonId,
  onSelectPerson,
  onCommitDatabase,
  onNavigateToNewHiring,
  initialDocsMode = 'closed',
  initialFilter = 'all',
}) => {
  const [searchQuery, setSearchQuery] = useState('');
  const [filter, setFilter] = useState<PeopleFilter>(initialFilter);
  const [genderFilter, setGenderFilter] = useState<'all' | GenderType>('all');
  const [religionFilter, setReligionFilter] = useState<'all' | ReligionType>('all');
  const [categoryFilter, setCategoryFilter] = useState<'all' | ApplicationCategory>(
    'all'
  );
  const [sortKey, setSortKey] = useState<PeopleSortKey>('startDate');
  const [sortDir, setSortDir] = useState<SortDirection>('asc');

  const [editingPerson, setEditingPerson] = useState<PersonRecord | null>(null);
  const [editForm, setEditForm] = useState({
    fullNameAr: '',
    fullNameEn: '',
    nationalId: '',
    passportNumber: '',
    passportCountry: '',
    phone: '',
    address: '',
    station: '',
    previousJob: '',
    educationLevel: '',
    gender: '' as GenderType | '',
    maritalStatus: '',
    religion: '' as ReligionType | '',
    militaryStatus: '' as MilitaryStatusType | '',
    lastSalary: '',
    notes: '',
  });
  const [editCountrySelect, setEditCountrySelect] = useState('');
  const [editCountryOther, setEditCountryOther] = useState('');
  const [editEnglishWasAuto, setEditEnglishWasAuto] = useState(false);
  const [editErrors, setEditErrors] = useState<Record<string, string>>({});
  const [isSavingEdit, setIsSavingEdit] = useState(false);

  const [banModalPerson, setBanModalPerson] = useState<PersonRecord | null>(null);
  const [banReasonInput, setBanReasonInput] = useState('');
  const [banError, setBanError] = useState('');

  const [endServicePeriod, setEndServicePeriod] = useState<EmploymentPeriodRecord | null>(
    null
  );
  const [exitDate, setExitDate] = useState(getTodayISO());
  const [exitReason, setExitReason] = useState(db.settings.exitReasons[0] || 'استقالة');
  const [exitNote, setExitNote] = useState('');
  const [banOnExit, setBanOnExit] = useState(false);
  const [banOnExitReason, setBanOnExitReason] = useState('');
  const [endServiceError, setEndServiceError] = useState('');
  const [completedEndServicePeriodId, setCompletedEndServicePeriodId] = useState<
    string | null
  >(null);
  const [docsReturnPeriodId, setDocsReturnPeriodId] = useState<string | null>(null);

  const [previewImage, setPreviewImage] = useState<{
    fileName: string;
    dataUrl: string;
  } | null>(null);
  const [previewError, setPreviewError] = useState<string | null>(null);

  const [docsModeByAppId, setDocsModeByAppId] = useState<Record<string, DocsMode>>({});
  const [activeWorkflowAppId, setActiveWorkflowAppId] = useState<string | null>(null);
  const [editingJobApp, setEditingJobApp] = useState<ApplicationRecord | null>(null);

  const handleDocsModeAction = (appId: string, action: DocsModeAction) => {
    setDocsModeByAppId((prev) => ({
      ...prev,
      [appId]: resolveDocsMode(prev[appId] ?? initialDocsMode, action),
    }));
  };

  const [quickCompleteTarget, setQuickCompleteTarget] = useState<{
    person: PersonRecord;
    missing: PersonMissingInfo;
  } | null>(null);
  const [quickForm, setQuickForm] = useState({
    nationalId: '',
    passportNumber: '',
    passportCountry: '',
    phone: '',
    address: '',
    station: '',
    gender: '' as GenderType | '',
    religion: '' as ReligionType | '',
    actualStartDate: '',
    department: '',
    jobTitle: '',
  });
  const [quickError, setQuickError] = useState<string | null>(null);
  const [isSavingQuick, setIsSavingQuick] = useState(false);
  const [quickSavedNotice, setQuickSavedNotice] = useState<string | null>(null);

  const [deleteModalTarget, setDeleteModalTarget] = useState<
    | {
        kind: 'person';
        person: PersonRecord;
        appsCount: number;
        periodsCount: number;
        attachmentsCount: number;
        codesSummary: string;
        confirmPrompt: string;
        requiredMatchValue: string;
      }
    | {
        kind: 'application';
        application: ApplicationRecord;
        attachmentsCount: number;
        linkedCode?: number;
      }
    | null
  >(null);
  const [isDeletingTarget, setIsDeletingTarget] = useState(false);
  const [deleteTargetError, setDeleteTargetError] = useState<string | null>(null);

  const periodsByPerson = useMemo(() => {
    const map = new Map<string, EmploymentPeriodRecord[]>();
    for (const period of db.employmentPeriods) {
      if (period.archived) continue;
      const list = map.get(period.personId) || [];
      list.push(period);
      map.set(period.personId, list);
    }
    return map;
  }, [db.employmentPeriods]);

  const appsByPerson = useMemo(() => {
    const map = new Map<string, ApplicationRecord[]>();
    for (const app of db.applications) {
      if (app.archived) continue;
      const list = map.get(app.personId) || [];
      list.push(app);
      map.set(app.personId, list);
    }
    return map;
  }, [db.applications]);

  const metricsByPerson = useMemo(() => {
    const map = new Map<string, PersonSortMetrics>();
    for (const person of db.people) {
      map.set(
        person.id,
        extractPersonSortMetrics(
          person,
          periodsByPerson.get(person.id) || [],
          appsByPerson.get(person.id) || []
        )
      );
    }
    return map;
  }, [db.people, periodsByPerson, appsByPerson]);

  const missingDocsWorkers = useMemo(() => listMissingDocsWorkers(db), [db]);

  const filteredMissingDocsWorkers = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return missingDocsWorkers;
    return missingDocsWorkers.filter(
      (row) =>
        row.fullNameAr.toLowerCase().includes(q) ||
        String(row.employeeCode).includes(q) ||
        row.missingLabels.some((label) => label.toLowerCase().includes(q))
    );
  }, [missingDocsWorkers, searchQuery]);

  const filteredPeople = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();

    return db.people
      .filter((person) => {
        const isArchived = Boolean(person.archived);
        if (filter === 'archived') {
          if (!isArchived) return false;
        } else if (isArchived) {
          return false;
        }

        const personPeriods = periodsByPerson.get(person.id) || [];
        const personApps = appsByPerson.get(person.id) || [];
        const hasActivePeriod = personPeriods.some((p) => p.status === 'نشط');

        if (filter === 'active' && !hasActivePeriod) return false;
        if (filter === 'new_apps' && !personApps.some((a) => a.status === 'جديد')) {
          return false;
        }
        if (
          filter === 'approved_apps' &&
          !personApps.some((a) => a.status === 'معتمد')
        ) {
          return false;
        }
        if (filter === 'returning' && personPeriods.length < 2) return false;
        if (filter === 'banned' && !person.isBannedFromRehire) return false;

        const personGender = resolvePersonGender(person);
        if (genderFilter !== 'all' && personGender !== genderFilter) return false;
        if (
          religionFilter !== 'all' &&
          religionBase(person.religion) !== religionBase(religionFilter)
        ) {
          return false;
        }
        if (
          categoryFilter !== 'all' &&
          !personApps.some((a) => a.category === categoryFilter)
        ) {
          return false;
        }

        if (!q) return true;

        if (person.fullNameAr.toLowerCase().includes(q)) return true;
        if (person.fullNameEn.toLowerCase().includes(q)) return true;
        if ((person.nationalId || '').toLowerCase().includes(q)) return true;
        if ((person.passportNumber || '').toLowerCase().includes(q)) return true;
        if ((person.passportCountry || '').toLowerCase().includes(q)) return true;
        if (person.phone.toLowerCase().includes(q)) return true;
        if (personGender.toLowerCase().includes(q)) return true;
        if ((person.religion || '').toLowerCase().includes(q)) return true;
        if ((person.maritalStatus || '').toLowerCase().includes(q)) return true;
        if (
          personApps.some(
            (a) =>
              (a.category || '').toLowerCase().includes(q) ||
              a.status.toLowerCase().includes(q) ||
              displayStatus(a.status).toLowerCase().includes(q)
          )
        ) {
          return true;
        }

        const codeMatch = personPeriods.some(
          (p) => String(p.employeeCode) === q || String(p.employeeCode).includes(q)
        );
        if (codeMatch) return true;

        return false;
      })
      .sort((a, b) => {
        const ma =
          metricsByPerson.get(a.id) ||
          extractPersonSortMetrics(
            a,
            periodsByPerson.get(a.id) || [],
            appsByPerson.get(a.id) || []
          );
        const mb =
          metricsByPerson.get(b.id) ||
          extractPersonSortMetrics(
            b,
            periodsByPerson.get(b.id) || [],
            appsByPerson.get(b.id) || []
          );
        return comparePersonSortMetrics(ma, mb, sortKey, sortDir);
      });
  }, [
    db.people,
    periodsByPerson,
    appsByPerson,
    metricsByPerson,
    filter,
    genderFilter,
    religionFilter,
    categoryFilter,
    searchQuery,
    sortKey,
    sortDir,
  ]);

  const missingInfoByPerson = useMemo(() => {
    const map = new Map<string, PersonMissingInfo>();
    for (const person of db.people) {
      map.set(person.id, getPersonMissingFields(db, person));
    }
    return map;
  }, [db]);

  const selectedPerson = useMemo(
    () => db.people.find((p) => p.id === selectedPersonId) || null,
    [db.people, selectedPersonId]
  );

  useEffect(() => {
    setDocsReturnPeriodId(null);
    setCompletedEndServicePeriodId(null);
  }, [selectedPersonId]);

  const selectedPersonMissing = selectedPerson
    ? missingInfoByPerson.get(selectedPerson.id)
    : undefined;

  const selectedPersonPeriods = useMemo(() => {
    if (!selectedPerson) return [];
    return [...(periodsByPerson.get(selectedPerson.id) || [])].sort((a, b) =>
      (b.actualStartDate || '').localeCompare(a.actualStartDate || '')
    );
  }, [selectedPerson, periodsByPerson]);

  const selectedPersonApps = useMemo(() => {
    if (!selectedPerson) return [];
    return [...(appsByPerson.get(selectedPerson.id) || [])].sort((a, b) =>
      (b.registrationDate || '').localeCompare(a.registrationDate || '')
    );
  }, [selectedPerson, appsByPerson]);

  const selectedPersonNationalIdMeta = useMemo(() => {
    if (
      !selectedPerson ||
      selectedPerson.nationalityType !== 'egyptian' ||
      !selectedPerson.nationalId
    ) {
      return null;
    }
    const parsed = parseEgyptianNationalId(selectedPerson.nationalId);
    return parsed.valid ? parsed.data : null;
  }, [selectedPerson]);

  const editNationalIdParsed = useMemo(() => {
    if (!editingPerson || editingPerson.nationalityType !== 'egyptian') return null;
    if (!editForm.nationalId.trim()) return null;
    return parseEgyptianNationalId(editForm.nationalId);
  }, [editingPerson, editForm.nationalId]);

  const editEffectiveGender: GenderType | undefined = editingPerson
    ? editingPerson.nationalityType === 'egyptian'
      ? deriveGenderFromEgyptianId(editForm.nationalId) || editingPerson.gender
      : editForm.gender || undefined
    : undefined;

  const editMaritalOptions = useMemo(
    () => resolveMaritalOptions(editEffectiveGender),
    [editEffectiveGender]
  );

  const editReligionOptions = useMemo(
    () => resolveReligionOptions(editEffectiveGender),
    [editEffectiveGender]
  );

  useEffect(() => {
    if (editingPerson && editEffectiveGender) {
      setEditForm((prev) => {
        const normalizedMarital = normalizeMaritalForGender(
          prev.maritalStatus,
          editEffectiveGender
        );
        const normalizedReligion = normalizeReligionForGender(
          prev.religion,
          editEffectiveGender
        ) as ReligionType | '';
        if (
          normalizedMarital === prev.maritalStatus &&
          normalizedReligion === prev.religion
        ) {
          return prev;
        }
        return {
          ...prev,
          maritalStatus: normalizedMarital,
          religion: normalizedReligion,
        };
      });
    }
  }, [editingPerson, editEffectiveGender]);

  const showEditMilitaryField = editingPerson
    ? isMilitaryRequired({
        nationalityType: editingPerson.nationalityType,
        nationalId: editForm.nationalId,
        gender: editEffectiveGender,
      })
    : false;

  const openEditPersonModal = (person: PersonRecord) => {
    const initialGender =
      person.nationalityType === 'egyptian'
        ? deriveGenderFromEgyptianId(person.nationalId) || person.gender || ''
        : person.gender || '';
    setEditingPerson(person);
    setEditForm({
      fullNameAr: person.fullNameAr,
      fullNameEn: person.fullNameEn,
      nationalId: person.nationalId || '',
      passportNumber: person.passportNumber || '',
      passportCountry: person.passportCountry || '',
      phone: person.phone,
      address: person.address,
      station: person.station,
      previousJob: person.previousJob,
      educationLevel: person.educationLevel || '',
      gender: initialGender,
      maritalStatus: normalizeMaritalForGender(
        person.maritalStatus,
        initialGender || undefined
      ),
      religion: normalizeReligionForGender(
        person.religion,
        initialGender || undefined
      ) as ReligionType | '',
      militaryStatus:
        person.militaryStatus && person.militaryStatus !== AR.hiring.militaryNotRequiredValue
          ? person.militaryStatus
          : '',
      lastSalary: person.lastSalary !== undefined ? String(person.lastSalary) : '',
      notes: person.notes,
    });
    const countryState = resolveCountryFormState(person.passportCountry);
    setEditCountrySelect(countryState.selectValue);
    setEditCountryOther(countryState.otherValue);
    setEditEnglishWasAuto(false);
    setEditErrors({});
  };

  const handleSavePersonEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingPerson || isReadOnly) return;

    const errs: Record<string, string> = {};
    if (!editForm.fullNameAr.trim()) errs.fullNameAr = AR.hiring.errors.fullNameArRequired;

    if (editForm.lastSalary.trim()) {
      const parsedLastSalary = Number(editForm.lastSalary.trim());
      if (!Number.isFinite(parsedLastSalary) || parsedLastSalary <= 0) {
        errs.lastSalary = AR.workflow.salaryInvalidError;
      }
    }

    let resolvedEditCountry = '';
    if (!editingPerson.isQuickExitRecord) {
      const phoneErr = validatePhone(editForm.phone);
      if (phoneErr) errs.phone = phoneErr;
      const stationErr = validateOptionalStation(editForm.station, db.settings.stations);
      if (stationErr) errs.station = stationErr;
      if (!editForm.address.trim()) errs.address = AR.hiring.errors.addressRequired;

      if (editingPerson.nationalityType === 'egyptian') {
        const idErr = validateNationalId(editForm.nationalId);
        if (idErr) errs.nationalId = idErr;
        const duplicate = db.people.find(
          (p) =>
            p.id !== editingPerson.id &&
            !p.isQuickExitRecord &&
            p.nationalityType === 'egyptian' &&
            p.nationalId === editForm.nationalId.trim()
        );
        if (duplicate) errs.nationalId = AR.people.profile.editModal.duplicateNationalId;
      } else {
        if (editCountrySelect === OTHER_COUNTRY_VALUE) {
          const checked = sanitizeCountryInput(editCountryOther);
          if (!checked.ok) {
            errs.passportCountry =
              checked.errorKey === 'empty'
                ? AR.hiring.passportCountryOtherEmptyError
                : checked.errorKey === 'tooLong'
                  ? AR.hiring.passportCountryOtherTooLongError
                  : checked.errorKey === 'controlChars'
                    ? AR.hiring.passportCountryOtherControlCharsError
                    : AR.hiring.passportCountryOtherReservedError;
          } else {
            resolvedEditCountry = checked.value;
          }
        } else {
          resolvedEditCountry = editCountrySelect.trim();
        }
        const passErr = validatePassport(
          editForm.passportNumber,
          resolvedEditCountry
        );
        if (passErr.passportNumber) errs.passportNumber = passErr.passportNumber;
        if (!errs.passportCountry && passErr.passportCountry) {
          errs.passportCountry = passErr.passportCountry;
        }
      }
    }

    if (Object.keys(errs).length > 0) {
      setEditErrors(errs);
      return;
    }

    setIsSavingEdit(true);
    try {
      const now = new Date().toISOString();
      const newLogs: AuditLogRecord[] = [];
      const entityLabel = editForm.fullNameAr.trim();

      const track = (fieldName: string, oldVal?: string, newVal?: string) => {
        const o = (oldVal || '').trim() || AR.common.dash;
        const n = (newVal || '').trim() || AR.common.dash;
        if (o !== n) {
          newLogs.push({
            id: generateId(),
            entityType: 'person',
            entityId: editingPerson.id,
            entityLabel,
            fieldName,
            oldValue: o,
            newValue: n,
            changedAt: now,
          });
        }
      };

      track(
        AR.people.profile.editModal.auditFieldNameAr,
        editingPerson.fullNameAr,
        editForm.fullNameAr
      );
      track(
        AR.people.profile.editModal.auditFieldNameEn,
        editingPerson.fullNameEn,
        editForm.fullNameEn
      );
      if (editingPerson.nationalityType === 'egyptian' && !editingPerson.isQuickExitRecord) {
        track(
          AR.people.profile.editModal.auditFieldNationalId,
          editingPerson.nationalId,
          editForm.nationalId
        );
      } else if (editingPerson.nationalityType === 'foreign') {
        track(
          AR.people.profile.editModal.auditFieldPassport,
          `${editingPerson.passportNumber || ''} (${editingPerson.passportCountry || ''})`,
          `${editForm.passportNumber.trim()} (${resolvedEditCountry})`
        );
      }

      const nextGender: GenderType | undefined =
        editingPerson.nationalityType === 'egyptian'
          ? deriveGenderFromEgyptianId(editForm.nationalId) || editingPerson.gender
          : editForm.gender || undefined;

      const nextMilitary: MilitaryStatusType | undefined = isMilitaryRequired({
        nationalityType: editingPerson.nationalityType,
        nationalId: editForm.nationalId,
        gender: nextGender,
      })
        ? editForm.militaryStatus || undefined
        : AR.hiring.militaryNotRequiredValue;

      const nextLastSalary = editForm.lastSalary.trim()
        ? Number(editForm.lastSalary.trim())
        : undefined;

      const nextPeople = db.people.map((p) =>
        p.id === editingPerson.id
          ? {
              ...p,
              fullNameAr: editForm.fullNameAr.trim(),
              fullNameEn: editForm.fullNameEn.trim(),
              nationalId:
                p.nationalityType === 'egyptian' && !p.isQuickExitRecord
                  ? editForm.nationalId.trim()
                  : p.nationalId,
              passportNumber:
                p.nationalityType === 'foreign'
                  ? editForm.passportNumber.trim()
                  : undefined,
              passportCountry:
                p.nationalityType === 'foreign'
                  ? resolvedEditCountry
                  : undefined,
              phone: editForm.phone.trim(),
              address: editForm.address.trim(),
              station: editForm.station.trim(),
              previousJob: editForm.previousJob.trim(),
              educationLevel: editForm.educationLevel.trim() || undefined,
              gender: nextGender,
              maritalStatus: (normalizeMaritalForGender(
                editForm.maritalStatus,
                nextGender
              ) || undefined) as MaritalStatusType | undefined,
              religion: (normalizeReligionForGender(
                editForm.religion,
                nextGender
              ) || undefined) as ReligionType | undefined,
              militaryStatus: nextMilitary,
              lastSalary: nextLastSalary,
              notes: editForm.notes.trim(),
              updatedAt: now,
            }
          : p
      );

      await onCommitDatabase({
        ...db,
        people: nextPeople,
        auditLogs: [...db.auditLogs, ...newLogs],
      });
      setEditingPerson(null);
    } catch (err) {
      setEditErrors({
        general:
          err instanceof Error ? err.message : AR.people.profile.editModal.saveError,
      });
    } finally {
      setIsSavingEdit(false);
    }
  };

  const handleToggleBanConfirm = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!banModalPerson || isReadOnly) return;

    const turningOnBan = !banModalPerson.isBannedFromRehire;
    if (turningOnBan && !banReasonInput.trim()) {
      setBanError(AR.people.profile.banModal.reasonRequired);
      return;
    }

    const now = new Date().toISOString();
    const nextPeople = db.people.map((p) =>
      p.id === banModalPerson.id
        ? {
            ...p,
            isBannedFromRehire: turningOnBan,
            banReason: turningOnBan ? banReasonInput.trim() : undefined,
            updatedAt: now,
          }
        : p
    );

    await onCommitDatabase({
      ...db,
      people: nextPeople,
    });
    setBanModalPerson(null);
    setBanReasonInput('');
    setBanError('');
  };

  const handleToggleArchivePerson = async (person: PersonRecord) => {
    if (isReadOnly) return;
    const now = new Date().toISOString();
    const nextPeople = db.people.map((p) =>
      p.id === person.id
        ? { ...p, archived: !p.archived, updatedAt: now }
        : p
    );
    await onCommitDatabase({ ...db, people: nextPeople });
  };

  const handleEndServiceSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!endServicePeriod || !selectedPerson || isReadOnly) return;

    try {
      const nextDb = endPeriod(db, {
        periodId: endServicePeriod.id,
        exitDate,
        exitReason,
        exitNote,
        banOnExit,
        banReason: banOnExitReason,
      });
      await onCommitDatabase(nextDb);
      setCompletedEndServicePeriodId(endServicePeriod.id);
      setExitNote('');
      setBanOnExit(false);
      setBanOnExitReason('');
      setEndServiceError('');
    } catch (err) {
      setEndServiceError(
        err instanceof Error ? err.message : 'تعذر تسجيل إنهاء الخدمة.'
      );
    }
  };

  const handleViewAttachment = async (relativePath: string, fileName: string) => {
    setPreviewError(null);
    const dataUrl = await storageService.readAttachment(relativePath);
    if (!dataUrl) {
      setPreviewError(`${AR.people.profile.attachmentNotFoundPrefix} (${fileName})`);
      return;
    }
    setPreviewImage({ fileName, dataUrl });
  };

  const quickEffectiveGender: GenderType | undefined = quickCompleteTarget
    ? quickCompleteTarget.person.nationalityType === 'egyptian'
      ? deriveGenderFromEgyptianId(quickForm.nationalId) ||
        quickForm.gender ||
        resolvePersonGender(quickCompleteTarget.person) ||
        undefined
      : quickForm.gender ||
        resolvePersonGender(quickCompleteTarget.person) ||
        undefined
    : undefined;

  const quickReligionOptions = useMemo(
    () => resolveReligionOptions(quickEffectiveGender),
    [quickEffectiveGender]
  );

  useEffect(() => {
    if (quickCompleteTarget && quickEffectiveGender) {
      setQuickForm((prev) => {
        const normalized = normalizeReligionForGender(
          prev.religion,
          quickEffectiveGender
        ) as ReligionType | '';
        return normalized === prev.religion
          ? prev
          : { ...prev, religion: normalized };
      });
    }
  }, [quickCompleteTarget, quickEffectiveGender]);

  const openQuickCompleteModal = (person: PersonRecord, missing: PersonMissingInfo) => {
    const targetPeriod = missing.targetPeriodId
      ? db.employmentPeriods.find((p) => p.id === missing.targetPeriodId)
      : undefined;
    const personGender = resolvePersonGender(person) || undefined;
    setQuickForm({
      nationalId: person.nationalId || '',
      passportNumber: person.passportNumber || '',
      passportCountry: person.passportCountry || '',
      phone: person.phone || '',
      address: person.address || '',
      station: person.station || '',
      gender: personGender || '',
      religion: normalizeReligionForGender(
        person.religion,
        personGender
      ) as ReligionType | '',
      actualStartDate: targetPeriod?.startDateUnknown
        ? ''
        : targetPeriod?.actualStartDate || '',
      department: targetPeriod?.department || '',
      jobTitle: targetPeriod?.jobTitle || '',
    });
    setQuickError(null);
    setQuickSavedNotice(null);
    setQuickCompleteTarget({ person, missing });
  };

  const handleSaveQuickComplete = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!quickCompleteTarget || isReadOnly) return;

    setQuickError(null);
    setIsSavingQuick(true);
    try {
      const { person, missing } = quickCompleteTarget;
      const keys = new Set(missing.missingKeys);
      const nextDb = applyQuickCompletePerson(db, {
        personId: person.id,
        nationalId:
          keys.has('identity') && person.nationalityType === 'egyptian'
            ? quickForm.nationalId
            : undefined,
        passportNumber:
          keys.has('identity') && person.nationalityType === 'foreign'
            ? quickForm.passportNumber
            : undefined,
        passportCountry:
          keys.has('identity') && person.nationalityType === 'foreign'
            ? quickForm.passportCountry
            : undefined,
        phone: keys.has('phone') ? quickForm.phone : undefined,
        address: keys.has('address') ? quickForm.address : undefined,
        station: keys.has('station') ? quickForm.station : undefined,
        gender: keys.has('gender') && quickForm.gender ? quickForm.gender : undefined,
        religion:
          keys.has('religion') && quickForm.religion ? quickForm.religion : undefined,
        targetPeriodId: missing.targetPeriodId,
        actualStartDate: keys.has('startDate') ? quickForm.actualStartDate : undefined,
        department: keys.has('department') ? quickForm.department : undefined,
        jobTitle: keys.has('jobTitle') ? quickForm.jobTitle : undefined,
      });

      await onCommitDatabase(nextDb);
      setQuickCompleteTarget(null);
      setQuickSavedNotice(AR.people.profile.quickCompleteSaved);
    } catch (err) {
      setQuickError(
        err instanceof Error ? err.message : AR.people.profile.editModal.saveError
      );
    } finally {
      setIsSavingQuick(false);
    }
  };

  if (selectedPerson) {
    const selectedPersonGender = resolvePersonGender(selectedPerson);
    return (
      <div className="space-y-4 max-w-6xl">
        <div className="flex flex-wrap items-center justify-between gap-2.5">
          <button
            type="button"
            onClick={() => {
              setActiveWorkflowAppId(null);
              setDocsModeByAppId({});
              setEditingJobApp(null);
              onSelectPerson(null);
            }}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-slate-700 bg-white border border-slate-300 rounded hover:bg-slate-50 transition-colors"
          >
            <ArrowRight className="w-3.5 h-3.5" />
            <span>{AR.people.profile.backToList}</span>
          </button>

          {!isReadOnly && (
            <div className="flex flex-wrap items-center gap-2">
              {selectedPersonMissing?.isMissing && (
                <button
                  type="button"
                  onClick={() =>
                    openQuickCompleteModal(selectedPerson, selectedPersonMissing)
                  }
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-amber-950 bg-amber-100 border border-amber-300 rounded hover:bg-amber-200 transition-colors"
                >
                  <AlertTriangle className="w-3.5 h-3.5 text-amber-800" />
                  <span>{AR.people.profile.quickCompleteButton}</span>
                </button>
              )}
              <button
                type="button"
                onClick={() => openEditPersonModal(selectedPerson)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-slate-700 bg-white border border-slate-300 rounded hover:bg-slate-50 transition-colors"
              >
                <Edit3 className="w-3.5 h-3.5" />
                <span>{AR.people.profile.editBasicInfo}</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setBanModalPerson(selectedPerson);
                  setBanReasonInput(selectedPerson.banReason || '');
                  setBanError('');
                }}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold border rounded transition-colors ${
                  selectedPerson.isBannedFromRehire
                    ? 'text-emerald-800 bg-emerald-50 border-emerald-300 hover:bg-emerald-100'
                    : 'text-red-800 bg-red-50 border-red-300 hover:bg-red-100'
                }`}
              >
                {selectedPerson.isBannedFromRehire ? (
                  <>
                    <ShieldCheck className="w-3.5 h-3.5" />
                    <span>{AR.people.profile.unbanButton}</span>
                  </>
                ) : (
                  <>
                    <ShieldAlert className="w-3.5 h-3.5" />
                    <span>{AR.people.profile.banButton}</span>
                  </>
                )}
              </button>
              <button
                type="button"
                onClick={() => handleToggleArchivePerson(selectedPerson)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-slate-700 bg-white border border-slate-300 rounded hover:bg-slate-50 transition-colors"
              >
                {selectedPerson.archived ? (
                  <>
                    <ArchiveRestore className="w-3.5 h-3.5" />
                    <span>{AR.people.profile.unarchiveButton}</span>
                  </>
                ) : (
                  <>
                    <Archive className="w-3.5 h-3.5" />
                    <span>{AR.people.profile.archiveButton}</span>
                  </>
                )}
              </button>
              <button
                type="button"
                onClick={() => {
                  const allPersonApps = db.applications.filter(
                    (a) => a.personId === selectedPerson.id
                  );
                  const allPersonPeriods = db.employmentPeriods.filter(
                    (p) => p.personId === selectedPerson.id
                  );
                  const attachmentPaths = new Set<string>();
                  for (const a of allPersonApps) {
                    for (const att of a.attachments || []) {
                      if (att.relativePath) attachmentPaths.add(att.relativePath);
                    }
                  }
                  const codesList = Array.from(
                    new Set(
                      allPersonPeriods
                        .map((p) => p.employeeCode)
                        .filter((c) => Number.isInteger(c) && c > 0)
                    )
                  );
                  let confirmPrompt: string = AR.people.profile.deleteModal.confirmPromptName;
                  let requiredMatchValue = selectedPerson.fullNameAr;
                  if (selectedPerson.nationalityType === 'egyptian' && selectedPerson.nationalId) {
                    confirmPrompt = AR.people.profile.deleteModal.confirmPromptNationalId;
                    requiredMatchValue = selectedPerson.nationalId;
                  } else if (selectedPerson.nationalityType === 'foreign' && selectedPerson.passportNumber) {
                    confirmPrompt = AR.people.profile.deleteModal.confirmPromptPassport;
                    requiredMatchValue = selectedPerson.passportNumber;
                  }
                  setDeleteTargetError(null);
                  setDeleteModalTarget({
                    kind: 'person',
                    person: selectedPerson,
                    appsCount: allPersonApps.length,
                    periodsCount: allPersonPeriods.length,
                    attachmentsCount: attachmentPaths.size,
                    codesSummary: codesList.join('، ') || '—',
                    confirmPrompt,
                    requiredMatchValue,
                  });
                }}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-red-700 bg-red-50 border border-red-300 rounded hover:bg-red-100 transition-colors"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>{AR.people.profile.deletePersonButton}</span>
              </button>
            </div>
          )}
        </div>

        {quickSavedNotice && (
          <div className="p-2.5 bg-emerald-50 border border-emerald-200 rounded flex items-center gap-2 text-xs text-emerald-900">
            <CheckCircle2 className="w-4 h-4 text-emerald-700 shrink-0" />
            <span>{quickSavedNotice}</span>
          </div>
        )}

        {selectedPerson.isBannedFromRehire && (
          <div className="p-3 bg-red-50 border border-red-300 rounded-md flex items-start gap-2.5">
            <ShieldAlert className="w-4 h-4 text-red-700 shrink-0 mt-0.5" />
            <div className="text-xs">
              <div className="font-bold text-red-950">
                {pickGendered('peopleBannedTitle', selectedPersonGender)}
              </div>
              <div className="text-red-800 mt-0.5">
                {AR.people.profile.bannedReasonPrefix}{' '}
                {selectedPerson.banReason || AR.people.profile.bannedReasonFallback}
              </div>
            </div>
          </div>
        )}

        {/* Person Summary */}
        <section className="bg-white border border-slate-200 rounded-md p-4">
          <div className="flex flex-wrap items-start justify-between gap-3 pb-3 border-b border-slate-200">
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="text-base font-bold text-slate-900">
                  {selectedPerson.fullNameAr}
                </h2>
                {selectedPerson.isQuickExitRecord && (
                  <span className="px-2 py-0.5 text-[11px] font-semibold bg-amber-50 text-amber-800 border border-amber-200 rounded">
                    {AR.people.table.quickExitBadge}
                  </span>
                )}
                {selectedPersonMissing?.isMissing && (
                  <span
                    title={`${AR.people.table.missingTooltipPrefix} ${selectedPersonMissing.missingLabels.join('، ')}`}
                    className="px-2 py-0.5 text-[11px] font-semibold bg-amber-50 text-amber-800 border border-amber-300 rounded"
                  >
                    {AR.people.table.missingDataBadge}
                  </span>
                )}
              </div>
              {selectedPerson.fullNameEn && (
                <div className="text-xs text-slate-600 ltr-field mt-0.5 text-right">
                  {selectedPerson.fullNameEn}
                </div>
              )}
            </div>
            <div className="flex flex-wrap items-center gap-2 text-xs text-slate-600">
              {selectedPersonNationalIdMeta && (
                <span className="px-2 py-0.5 bg-slate-100 border border-slate-200 rounded text-slate-700 tabular-nums">
                  {selectedPersonNationalIdMeta.gender} · ميلاد{' '}
                  {selectedPersonNationalIdMeta.birthDate}
                </span>
              )}
              <span className="px-2 py-0.5 bg-slate-100 border border-slate-200 rounded font-medium text-slate-700">
                {selectedPerson.nationalityType === 'egyptian'
                  ? pickGendered('nationalityEgyptian', selectedPersonGender)
                  : `${pickGendered('nationalityForeignShort', selectedPersonGender)} (${
                      selectedPerson.passportCountry || AR.common.dash
                    })`}
              </span>
              <span className="font-mono tabular-nums font-bold text-[#14476B] ltr-field px-2 py-0.5 bg-sky-50 border border-sky-200 rounded">
                {formatIdentityDisplay(selectedPerson)}
              </span>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 pt-3 text-xs">
            <div>
              <div className="text-slate-500">{AR.people.profile.phoneLabel}</div>
              <div className="font-semibold text-slate-900 tabular-nums ltr-field mt-0.5 text-right">
                {selectedPerson.phone || AR.common.dash}
              </div>
            </div>
            <div>
              <div className="text-slate-500">{AR.people.profile.stationLabel}</div>
              <div className="font-semibold text-slate-900 mt-0.5">
                {selectedPerson.station || AR.common.dash}
              </div>
            </div>
            <div>
              <div className="text-slate-500">{AR.people.profile.previousJobLabel}</div>
              <div className="font-semibold text-slate-900 mt-0.5">
                {selectedPerson.previousJob || AR.common.dash}
              </div>
            </div>
            <div>
              <div className="text-slate-500">{AR.people.profile.addressLabel}</div>
              <div className="font-semibold text-slate-900 mt-0.5">
                {selectedPerson.address || AR.common.dash}
              </div>
            </div>
            <div>
              <div className="text-slate-500">{AR.people.profile.genderLabel}</div>
              <div className="font-semibold text-slate-900 mt-0.5">
                {resolvePersonGender(selectedPerson) || AR.common.dash}
              </div>
            </div>
            <div>
              <div className="text-slate-500">{AR.people.profile.maritalStatusLabel}</div>
              <div className="font-semibold text-slate-900 mt-0.5">
                {normalizeMaritalForGender(
                  selectedPerson.maritalStatus,
                  selectedPersonGender
                ) || AR.common.dash}
              </div>
            </div>
            <div>
              <div className="text-slate-500">{AR.people.profile.religionLabel}</div>
              <div className="font-semibold text-slate-900 mt-0.5">
                {normalizeReligionForGender(
                  selectedPerson.religion,
                  selectedPersonGender
                ) || AR.common.dash}
              </div>
            </div>
            <div>
              <div className="text-slate-500">{AR.people.profile.militaryStatusLabel}</div>
              <div className="font-semibold text-slate-900 mt-0.5">
                {resolveMilitaryStatusDisplay(selectedPerson) || AR.common.dash}
              </div>
            </div>
            <div>
              <div className="text-slate-500">{AR.people.profile.educationLevelLabel}</div>
              <div className="font-semibold text-slate-900 mt-0.5">
                {selectedPerson.educationLevel || AR.common.dash}
              </div>
            </div>
            <div>
              <div className="text-slate-500">
                {pickGendered('lastSalaryField', selectedPersonGender)}
              </div>
              <div className="font-semibold text-slate-900 tabular-nums mt-0.5">
                {selectedPerson.lastSalary !== undefined
                  ? `${selectedPerson.lastSalary} ${AR.common.egp}`
                  : AR.common.dash}
              </div>
            </div>
            {selectedPerson.notes && (
              <div className="sm:col-span-2 lg:col-span-4 pt-2 border-t border-slate-100">
                <span className="text-slate-500">{AR.people.profile.notesLabel}: </span>
                <span className="text-slate-800">{selectedPerson.notes}</span>
              </div>
            )}
          </div>
        </section>

        {/* Employment Periods */}
        <section className="bg-white border border-slate-200 rounded-md p-4">
          <div className="flex items-center gap-2 mb-3">
            <Briefcase className="w-4 h-4 text-[#14476B]" />
            <h3 className="text-sm font-bold text-slate-900">
              {AR.people.profile.periodsSectionTitle} ({selectedPersonPeriods.length})
            </h3>
          </div>

          {selectedPersonPeriods.length === 0 ? (
            <div className="p-3 bg-slate-50 border border-slate-200 rounded text-xs text-slate-500">
              {AR.people.profile.noPeriods}
            </div>
          ) : (
            <div className="overflow-x-auto border border-slate-200 rounded">
              <table className="w-full text-xs text-right">
                <thead className="bg-slate-100 border-b border-slate-200 text-slate-700">
                  <tr>
                    <th className="px-3 py-2 font-semibold">{AR.people.profile.periodsColCode}</th>
                    <th className="px-3 py-2 font-semibold">{AR.people.profile.periodsColDept}</th>
                    <th className="px-3 py-2 font-semibold">{AR.people.profile.periodsColJob}</th>
                    <th className="px-3 py-2 font-semibold">{AR.people.profile.periodsColStart}</th>
                    <th className="px-3 py-2 font-semibold">{AR.people.profile.periodsColEnd}</th>
                    <th className="px-3 py-2 font-semibold">{AR.people.profile.periodsColExitReason}</th>
                    <th className="px-3 py-2 font-semibold">{AR.people.profile.periodsColStatus}</th>
                    <th className="px-3 py-2 font-semibold">{AR.people.profile.periodsColAction}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200">
                  {selectedPersonPeriods.map((period) => (
                    <tr key={period.id} className="hover:bg-slate-50">
                      <td className="px-3 py-2 font-mono tabular-nums font-bold text-[#14476B]">
                        <span className="inline-flex items-center gap-1">
                          <span>{period.employeeCode}</span>
                          {period.status === 'نشط' &&
                            (() => {
                              const trashedMatches = findTrashedItemsByEmployeeCode(
                                db,
                                period.employeeCode
                              );
                              if (trashedMatches.length === 0) return null;
                              const tooltip = `${AR.people.profile.trashedCodeTooltipPrefix} ${trashedMatches
                                .map((m) => m.payload?.primaryLabel || m.snapshot)
                                .join(' | ')}`;
                              return (
                                <span
                                  title={tooltip}
                                  aria-label={tooltip}
                                  className="inline-flex items-center text-sky-700 cursor-help"
                                >
                                  <Info className="w-3.5 h-3.5" />
                                </span>
                              );
                            })()}
                        </span>
                      </td>
                      <td className="px-3 py-2">{period.department || AR.common.dash}</td>
                      <td className="px-3 py-2">{period.jobTitle || AR.common.dash}</td>
                      <td className="px-3 py-2 tabular-nums">
                        {period.startDateUnknown
                          ? AR.people.profile.startDateUnknownTag
                          : period.actualStartDate}
                      </td>
                      <td className="px-3 py-2 tabular-nums">
                        {period.endDate || AR.common.dash}
                      </td>
                      <td className="px-3 py-2">
                        <div>{period.exitReason || AR.common.dash}</div>
                        {period.exitNote && (
                          <div className="text-[11px] text-slate-500">{period.exitNote}</div>
                        )}
                      </td>
                      <td className="px-3 py-2">
                        <span
                          className={`inline-block px-2 py-0.5 text-[11px] font-semibold rounded border ${
                            period.status === 'نشط'
                              ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                              : 'bg-slate-100 text-slate-700 border-slate-200'
                          }`}
                        >
                          {period.status === 'نشط'
                            ? AR.people.table.statusActive
                            : period.status}
                        </span>
                      </td>
                      <td className="px-3 py-2">
                        {period.status === 'نشط' ? (
                          !isReadOnly ? (
                            <button
                              type="button"
                              onClick={() => {
                                setEndServicePeriod(period);
                                setCompletedEndServicePeriodId(null);
                                setExitDate(getTodayISO());
                                setExitReason(db.settings.exitReasons[0] || 'استقالة');
                                setExitNote('');
                                setBanOnExit(false);
                                setBanOnExitReason('');
                                setEndServiceError('');
                              }}
                              className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-semibold text-red-700 bg-red-50 border border-red-200 rounded hover:bg-red-100 transition-colors whitespace-nowrap"
                            >
                              <LogOut className="w-3 h-3" />
                              <span>{AR.people.profile.endServiceButton}</span>
                            </button>
                          ) : (
                            <span className="text-slate-400">{AR.common.dash}</span>
                          )
                        ) : period.status === 'منتهي' ? (
                          <button
                            type="button"
                            data-docs-return-button="true"
                            data-period-id={period.id}
                            onClick={() => setDocsReturnPeriodId(period.id)}
                            className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-semibold text-[#14476B] bg-sky-50 border border-sky-200 rounded hover:bg-sky-100 transition-colors whitespace-nowrap"
                          >
                            <FileText className="w-3 h-3" />
                            <span>{AR.people.profile.docsReturnButton}</span>
                          </button>
                        ) : (
                          <span className="text-slate-400">{AR.common.dash}</span>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>

        {/* Applications List */}
        <section className="bg-white border border-slate-200 rounded-md p-4">
          <div className="flex items-center gap-2 mb-3">
            <FileText className="w-4 h-4 text-[#14476B]" />
            <h3 className="text-sm font-bold text-slate-900">
              {AR.people.profile.appsSectionTitle} ({selectedPersonApps.length})
            </h3>
          </div>

          {previewError && (
            <div className="mb-3 p-2.5 bg-red-50 border border-red-200 rounded text-xs text-red-800">
              {previewError}
            </div>
          )}

          {selectedPersonApps.length === 0 ? (
            <div className="p-3 bg-slate-50 border border-slate-200 rounded text-xs text-slate-500">
              {AR.people.profile.noApps}
            </div>
          ) : (
            <div className="divide-y divide-slate-200 border border-slate-200 rounded">
              {selectedPersonApps.map((app) => {
                const applicableDocLabels = getApplicableDocItemsByNationality(
                  selectedPerson,
                  db.settings
                );
                const normalizedDocs = normalizeDocumentsChecklist(
                  applicableDocLabels,
                  app.documentsChecklist,
                  {
                    gender: selectedPersonGender,
                    maleOnlyDocLabels: db.settings.maleOnlyDocLabels,
                  }
                );
                const applicableDocs = applicableDocumentItems(
                  normalizedDocs,
                  selectedPersonGender,
                  db.settings
                ).filter((d) => d.status !== 'غير منطبق');
                const presentCount = applicableDocs.filter(
                  (d) => d.status === 'موجود'
                ).length;
                const appDocsMode: DocsMode = docsModeByAppId[app.id] ?? initialDocsMode;
                const isWorkflowOpen = activeWorkflowAppId === app.id;

                return (
                  <div key={app.id} className="p-3 space-y-2.5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-2.5 text-xs">
                        <span className="font-mono tabular-nums font-bold text-[#14476B]">
                          {AR.people.profile.appNumberPrefix} {app.applicationNumber}
                        </span>
                        <span className="text-slate-300" aria-hidden="true">·</span>
                        <span className="tabular-nums text-slate-600">
                          {AR.people.profile.appRegDatePrefix} {app.registrationDate}
                        </span>
                        <span className="text-slate-300" aria-hidden="true">·</span>
                        <span
                          className={`inline-block px-2 py-0.5 text-[11px] font-semibold rounded border ${getAppBadgeClass(
                            app.status
                          )}`}
                        >
                          {displayStatus(app.status)}
                        </span>
                      </div>

                      <div className="flex flex-wrap items-center gap-3">
                        {!isReadOnly && (
                          <button
                            type="button"
                            onClick={() =>
                              setActiveWorkflowAppId(isWorkflowOpen ? null : app.id)
                            }
                            className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-semibold text-white bg-[#14476B] hover:bg-[#0F3856] rounded transition-colors"
                          >
                            <span>
                              {isWorkflowOpen
                                ? AR.people.profile.hideWorkflowButton
                                : app.status === 'باشر'
                                  ? AR.workflow.updateSalarySectionTitle
                                  : AR.people.profile.continueAppButton}
                            </span>
                            {isWorkflowOpen ? (
                              <ChevronUp className="w-3 h-3" />
                            ) : (
                              <ChevronDown className="w-3 h-3" />
                            )}
                          </button>
                        )}
                        {!isReadOnly && (
                          <button
                            type="button"
                            data-edit-job-button="true"
                            onClick={() => setEditingJobApp(app)}
                            className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-semibold text-[#14476B] bg-sky-50 border border-sky-200 hover:bg-sky-100 rounded transition-colors"
                          >
                            <Edit3 className="w-3 h-3" />
                            <span>{AR.people.profile.editJobButton}</span>
                          </button>
                        )}
                        {!isReadOnly && (
                          <button
                            type="button"
                            onClick={() => {
                              const linked = db.employmentPeriods.find(
                                (p) =>
                                  p.applicationId === app.id ||
                                  (app.employmentPeriodId ? p.id === app.employmentPeriodId : false)
                              );
                              setDeleteTargetError(null);
                              setDeleteModalTarget({
                                kind: 'application',
                                application: app,
                                attachmentsCount: app.attachments.length,
                                linkedCode: linked?.employeeCode,
                              });
                            }}
                            className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-semibold text-red-700 bg-red-50 border border-red-200 hover:bg-red-100 rounded transition-colors"
                          >
                            <Trash2 className="w-3 h-3" />
                            <span>{AR.people.profile.deleteAppButton}</span>
                          </button>
                        )}
                        <button
                          type="button"
                          data-row-docs-view-toggle="true"
                          onClick={() => handleDocsModeAction(app.id, 'view')}
                          className="text-xs font-semibold text-[#14476B] hover:underline"
                        >
                          {appDocsMode === 'view'
                            ? AR.workflow.docsHideViewButton
                            : `${AR.workflow.docsViewButton} (${presentCount}/${applicableDocs.length})`}
                        </button>
                      </div>
                    </div>

                    {(app.category ||
                      app.department ||
                      app.jobTitle ||
                      app.practicalTest ||
                      app.monthlySalary !== undefined ||
                      app.approvalDate) && (
                      <div className="flex flex-wrap items-center gap-2.5 text-xs text-slate-600">
                        {app.category && (
                          <span>
                            {AR.people.profile.categoryLabel} {app.category}
                          </span>
                        )}
                        {app.department && (
                          <span>
                            {app.category ? '· ' : ''}
                            {AR.people.profile.deptLabel} {app.department}
                          </span>
                        )}
                        {app.jobTitle && (
                          <span>
                            · {AR.people.profile.jobLabel} {app.jobTitle}
                          </span>
                        )}
                        {app.practicalTest && (
                          <span>
                            · {AR.people.profile.practicalTestLabel} {app.practicalTest}
                          </span>
                        )}
                        {app.monthlySalary !== undefined && (
                          <span className="tabular-nums">
                            · {AR.people.profile.salaryLabel} {app.monthlySalary}{' '}
                            {AR.common.egp}
                          </span>
                        )}
                        {app.approvalDate && (
                          <span className="tabular-nums">
                            · {AR.people.profile.approvalDateLabel} {app.approvalDate}
                          </span>
                        )}
                      </div>
                    )}

                    {app.rejectionOrNoShowReason && (
                      <div className="text-xs text-amber-900 bg-amber-50 border border-amber-200 rounded px-2.5 py-1.5">
                        السبب: {app.rejectionOrNoShowReason}
                      </div>
                    )}

                    {app.rehireExceptionNote && (
                      <div className="text-xs text-red-800 bg-red-50 border border-red-200 rounded px-2.5 py-1.5">
                        {AR.people.profile.exceptionNotePrefix} {app.rehireExceptionNote}
                      </div>
                    )}

                    {app.applicantNotes && (
                      <div className="text-xs text-slate-600">
                        {AR.people.profile.applicantNotesPrefix} {app.applicantNotes}
                      </div>
                    )}

                    <PrintActionBar
                      db={db}
                      application={app}
                      isReadOnly={isReadOnly}
                      onCommitDatabase={onCommitDatabase}
                      compact
                    />

                    {isWorkflowOpen && (
                      <div className="pt-2 border-t border-slate-200 bg-slate-50/70 p-3 rounded">
                        <ApplicationWorkflowPanel
                          db={db}
                          applicationId={app.id}
                          isReadOnly={isReadOnly}
                          onCommitDatabase={onCommitDatabase}
                          showPrintBar={false}
                          showDocsCard={false}
                        />
                      </div>
                    )}

                    <ApplicationDocsCard
                      db={db}
                      application={app}
                      person={selectedPerson}
                      isReadOnly={isReadOnly}
                      onCommitDatabase={onCommitDatabase}
                      mode={appDocsMode}
                      onModeAction={(action) => handleDocsModeAction(app.id, action)}
                      showViewButton={false}
                      onPreviewAttachment={(att) =>
                        handleViewAttachment(att.relativePath, att.fileName)
                      }
                    />
                  </div>
                );
              })}
            </div>
          )}
        </section>

        {/* Edit Person Modal */}
        {editingPerson && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4">
            <div className="w-full max-w-2xl max-h-[90vh] flex flex-col bg-white border border-slate-300 rounded-md shadow-xl overflow-hidden">
              <div className="px-5 py-3.5 bg-slate-50 border-b border-slate-200 flex items-center justify-between shrink-0">
                <h3 className="text-sm font-bold text-slate-900">
                  {AR.people.profile.editModal.title}
                </h3>
                <button
                  type="button"
                  onClick={() => setEditingPerson(null)}
                  className="p-1 text-slate-500 hover:text-slate-900"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
              <form
                onSubmit={handleSavePersonEdit}
                className="p-5 space-y-3.5 overflow-y-auto"
              >
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">
                      {AR.people.profile.editModal.fullNameAr}
                    </label>
                    <input
                      type="text"
                      value={editForm.fullNameAr}
                      onChange={(e) => {
                        const nextAr = e.target.value;
                        if (isReadOnly) {
                          setEditForm({ ...editForm, fullNameAr: nextAr });
                          return;
                        }
                        const resolved = resolveEnglishName(
                          nextAr,
                          editForm.fullNameEn,
                          editEnglishWasAuto
                        );
                        setEditForm({
                          ...editForm,
                          fullNameAr: nextAr,
                          fullNameEn: resolved.english,
                        });
                        setEditEnglishWasAuto(resolved.wasAuto);
                      }}
                      className="w-full px-3 py-1.5 text-sm border border-slate-300 rounded focus:border-[#14476B] focus:outline-none"
                    />
                    {editErrors.fullNameAr && (
                      <p className="mt-1 text-xs text-red-700">{editErrors.fullNameAr}</p>
                    )}
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">
                      {AR.people.profile.editModal.fullNameEn}
                    </label>
                    <input
                      type="text"
                      value={editForm.fullNameEn}
                      onChange={(e) => {
                        setEditForm({ ...editForm, fullNameEn: e.target.value });
                        setEditEnglishWasAuto(false);
                      }}
                      className="w-full px-3 py-1.5 text-sm ltr-field border border-slate-300 rounded focus:border-[#14476B] focus:outline-none"
                    />
                  </div>

                  {!editingPerson.isQuickExitRecord &&
                    (editingPerson.nationalityType === 'egyptian' ? (
                      <div>
                        <label className="block text-xs font-semibold text-slate-700 mb-1">
                          {AR.people.profile.editModal.nationalId}
                        </label>
                        <input
                          type="text"
                          maxLength={14}
                          value={editForm.nationalId}
                          onChange={(e) =>
                            setEditForm({ ...editForm, nationalId: e.target.value })
                          }
                          className="w-full px-3 py-1.5 text-sm ltr-field font-mono tabular-nums border border-slate-300 rounded focus:border-[#14476B] focus:outline-none"
                        />
                        {editErrors.nationalId ? (
                          <p className="mt-1 text-xs text-red-700">
                            {editErrors.nationalId}
                          </p>
                        ) : editNationalIdParsed && editNationalIdParsed.valid ? (
                          <p className="mt-1 text-[11px] text-[#14476B] tabular-nums">
                            {editNationalIdParsed.data.birthDate} ·{' '}
                            {editNationalIdParsed.data.gender} ·{' '}
                            {editNationalIdParsed.data.governorateName}
                          </p>
                        ) : null}
                      </div>
                    ) : (
                      <>
                        <div>
                          <label className="block text-xs font-semibold text-slate-700 mb-1">
                            {AR.people.profile.editModal.passportNumber}
                          </label>
                          <input
                            type="text"
                            value={editForm.passportNumber}
                            onChange={(e) =>
                              setEditForm({ ...editForm, passportNumber: e.target.value })
                            }
                            className="w-full px-3 py-1.5 text-sm ltr-field font-mono border border-slate-300 rounded focus:border-[#14476B] focus:outline-none"
                          />
                          {editErrors.passportNumber && (
                            <p className="mt-1 text-xs text-red-700">
                              {editErrors.passportNumber}
                            </p>
                          )}
                        </div>
                        <div>
                          <label className="block text-xs font-semibold text-slate-700 mb-1">
                            {AR.people.profile.editModal.passportCountry}
                          </label>
                          <select
                            value={editCountrySelect}
                            onChange={(e) => {
                              const val = e.target.value;
                              setEditCountrySelect(val);
                              if (val !== OTHER_COUNTRY_VALUE) {
                                setEditCountryOther('');
                                setEditForm({ ...editForm, passportCountry: val });
                              }
                              if (editErrors.passportCountry) {
                                setEditErrors({ ...editErrors, passportCountry: '' });
                              }
                            }}
                            className="w-full px-3 py-1.5 text-sm bg-white border border-slate-300 rounded focus:border-[#14476B] focus:outline-none"
                          >
                            <option value="">{AR.hiring.passportCountrySelectDefault}</option>
                            {COUNTRY_OPTIONS.map((country) => (
                              <option key={country} value={country}>
                                {country}
                              </option>
                            ))}
                            <option value={OTHER_COUNTRY_VALUE}>
                              {AR.hiring.passportCountryOtherOption}
                            </option>
                          </select>
                          {editCountrySelect === OTHER_COUNTRY_VALUE && (
                            <input
                              type="text"
                              maxLength={MAX_COUNTRY_LENGTH}
                              value={editCountryOther}
                              onChange={(e) => {
                                setEditCountryOther(e.target.value);
                                setEditForm({
                                  ...editForm,
                                  passportCountry: e.target.value,
                                });
                                if (editErrors.passportCountry) {
                                  setEditErrors({ ...editErrors, passportCountry: '' });
                                }
                              }}
                              placeholder={AR.hiring.passportCountryOtherPlaceholder}
                              className="mt-1.5 w-full px-3 py-1.5 text-sm border border-slate-300 rounded focus:border-[#14476B] focus:outline-none"
                            />
                          )}
                          {editErrors.passportCountry && (
                            <p className="mt-1 text-xs text-red-700">
                              {editErrors.passportCountry}
                            </p>
                          )}
                        </div>
                      </>
                    ))}

                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">
                      {AR.people.profile.editModal.phone}
                    </label>
                    <input
                      type="text"
                      value={editForm.phone}
                      onChange={(e) =>
                        setEditForm({ ...editForm, phone: e.target.value })
                      }
                      className="w-full px-3 py-1.5 text-sm ltr-field tabular-nums border border-slate-300 rounded focus:border-[#14476B] focus:outline-none"
                    />
                    {editErrors.phone && (
                      <p className="mt-1 text-xs text-red-700">{editErrors.phone}</p>
                    )}
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">
                      {AR.people.profile.editModal.station}
                    </label>
                    <input
                      type="text"
                      value={editForm.station}
                      onChange={(e) =>
                        setEditForm({ ...editForm, station: e.target.value })
                      }
                      className="w-full px-3 py-1.5 text-sm border border-slate-300 rounded focus:border-[#14476B] focus:outline-none"
                    />
                    {editErrors.station && (
                      <p className="mt-1 text-xs text-red-700">{editErrors.station}</p>
                    )}
                  </div>

                  <div className="sm:col-span-2">
                    <label className="block text-xs font-semibold text-slate-700 mb-1">
                      {AR.people.profile.editModal.address}
                    </label>
                    <input
                      type="text"
                      value={editForm.address}
                      onChange={(e) =>
                        setEditForm({ ...editForm, address: e.target.value })
                      }
                      className="w-full px-3 py-1.5 text-sm border border-slate-300 rounded focus:border-[#14476B] focus:outline-none"
                    />
                    {editErrors.address && (
                      <p className="mt-1 text-xs text-red-700">{editErrors.address}</p>
                    )}
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">
                      {AR.people.profile.editModal.previousJob}
                    </label>
                    <input
                      type="text"
                      value={editForm.previousJob}
                      onChange={(e) =>
                        setEditForm({ ...editForm, previousJob: e.target.value })
                      }
                      className="w-full px-3 py-1.5 text-sm border border-slate-300 rounded focus:border-[#14476B] focus:outline-none"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">
                      {AR.people.profile.editModal.educationLevel}
                    </label>
                    <input
                      type="text"
                      value={editForm.educationLevel}
                      onChange={(e) =>
                        setEditForm({ ...editForm, educationLevel: e.target.value })
                      }
                      className="w-full px-3 py-1.5 text-sm border border-slate-300 rounded focus:border-[#14476B] focus:outline-none"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">
                      {AR.people.profile.editModal.gender}
                    </label>
                    {editingPerson.nationalityType === 'egyptian' ? (
                      <div className="px-3 py-1.5 text-sm bg-slate-50 border border-slate-300 rounded text-slate-700">
                        {editEffectiveGender || AR.common.dash}
                      </div>
                    ) : (
                      <select
                        value={editForm.gender}
                        onChange={(e) =>
                          setEditForm({
                            ...editForm,
                            gender: e.target.value as GenderType | '',
                          })
                        }
                        className="w-full px-3 py-1.5 text-sm bg-white border border-slate-300 rounded focus:border-[#14476B] focus:outline-none"
                      >
                        <option value="">{AR.hiring.genderSelectDefault}</option>
                        {AR.hiring.genderOptions.map((g) => (
                          <option key={g} value={g}>
                            {g}
                          </option>
                        ))}
                      </select>
                    )}
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">
                      {AR.people.profile.editModal.maritalStatus}
                    </label>
                    <select
                      value={editForm.maritalStatus}
                      onChange={(e) =>
                        setEditForm({
                          ...editForm,
                          maritalStatus: e.target.value,
                        })
                      }
                      className="w-full px-3 py-1.5 text-sm bg-white border border-slate-300 rounded focus:border-[#14476B] focus:outline-none"
                    >
                      <option value="">{AR.hiring.maritalStatusSelectDefault}</option>
                      {editMaritalOptions.map((m) => (
                        <option key={m} value={m}>
                          {m}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">
                      {AR.people.profile.editModal.religion}
                    </label>
                    <select
                      value={editForm.religion}
                      onChange={(e) =>
                        setEditForm({
                          ...editForm,
                          religion: e.target.value as ReligionType | '',
                        })
                      }
                      className="w-full px-3 py-1.5 text-sm bg-white border border-slate-300 rounded focus:border-[#14476B] focus:outline-none"
                    >
                      <option value="">{AR.hiring.religionSelectDefault}</option>
                      {editReligionOptions.map((r) => (
                        <option key={r} value={r}>
                          {r}
                        </option>
                      ))}
                    </select>
                  </div>

                  {showEditMilitaryField && (
                    <div>
                      <label className="block text-xs font-semibold text-slate-700 mb-1">
                        {AR.people.profile.editModal.militaryStatus}
                      </label>
                      <select
                        value={editForm.militaryStatus}
                        onChange={(e) =>
                          setEditForm({
                            ...editForm,
                            militaryStatus: e.target.value as MilitaryStatusType | '',
                          })
                        }
                        className="w-full px-3 py-1.5 text-sm bg-white border border-slate-300 rounded focus:border-[#14476B] focus:outline-none"
                      >
                        <option value="">{AR.hiring.militaryStatusSelectDefault}</option>
                        {AR.hiring.militaryStatusOptions.map((ms) => (
                          <option key={ms} value={ms}>
                            {ms}
                          </option>
                        ))}
                      </select>
                    </div>
                  )}

                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">
                      {AR.people.profile.editModal.lastSalary}
                    </label>
                    <input
                      type="number"
                      min={1}
                      step="any"
                      value={editForm.lastSalary}
                      onChange={(e) =>
                        setEditForm({ ...editForm, lastSalary: e.target.value })
                      }
                      className="w-full px-3 py-1.5 text-sm ltr-field text-right tabular-nums border border-slate-300 rounded focus:border-[#14476B] focus:outline-none"
                    />
                    {editErrors.lastSalary && (
                      <p className="mt-1 text-xs text-red-700">{editErrors.lastSalary}</p>
                    )}
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">
                      {AR.people.profile.editModal.notes}
                    </label>
                    <input
                      type="text"
                      value={editForm.notes}
                      onChange={(e) =>
                        setEditForm({ ...editForm, notes: e.target.value })
                      }
                      className="w-full px-3 py-1.5 text-sm border border-slate-300 rounded focus:border-[#14476B] focus:outline-none"
                    />
                  </div>
                </div>

                {editErrors.general && (
                  <p className="text-xs text-red-700">{editErrors.general}</p>
                )}

                <div className="flex justify-end gap-2 pt-2">
                  <button
                    type="button"
                    onClick={() => setEditingPerson(null)}
                    className="px-3.5 py-1.5 text-xs font-semibold text-slate-700 bg-white border border-slate-300 rounded"
                  >
                    {AR.common.cancel}
                  </button>
                  <button
                    type="submit"
                    disabled={isSavingEdit}
                    className="px-4 py-1.5 text-xs font-semibold text-white bg-[#14476B] rounded hover:bg-[#0F3856]"
                  >
                    {isSavingEdit ? AR.common.saving : AR.common.saveChanges}
                  </button>
                </div>
              </form>
            </div>
          </div>
        )}

        {/* Ban / Unban Modal */}
        {banModalPerson && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4">
            <div className="w-full max-w-md bg-white border border-slate-300 rounded-md shadow-xl overflow-hidden">
              <div className="px-4 py-3 bg-slate-50 border-b border-slate-200 flex items-center justify-between">
                <h3 className="text-sm font-bold text-slate-900">
                  {banModalPerson.isBannedFromRehire
                    ? AR.people.profile.banModal.unbanTitle
                    : AR.people.profile.banModal.banTitle}
                </h3>
                <button
                  type="button"
                  onClick={() => setBanModalPerson(null)}
                  className="p-1 text-slate-500 hover:text-slate-900"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
              <form onSubmit={handleToggleBanConfirm} className="p-4 space-y-3.5">
                {banModalPerson.isBannedFromRehire ? (
                  <p className="text-xs text-slate-700 leading-relaxed">
                    {AR.people.profile.banModal.unbanConfirmPrefix}{' '}
                    <strong>{banModalPerson.fullNameAr}</strong>
                    {AR.people.profile.banModal.unbanConfirmSuffix}
                  </p>
                ) : (
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">
                      {AR.people.profile.banModal.reasonLabel}
                    </label>
                    <textarea
                      rows={3}
                      value={banReasonInput}
                      onChange={(e) => {
                        setBanReasonInput(e.target.value);
                        setBanError('');
                      }}
                      placeholder={AR.people.profile.banModal.reasonPlaceholder}
                      className="w-full px-3 py-1.5 text-sm border border-slate-300 rounded focus:border-[#14476B] focus:outline-none"
                    />
                    {banError && (
                      <p className="mt-1 text-xs text-red-700">{banError}</p>
                    )}
                  </div>
                )}

                <div className="flex justify-end gap-2">
                  <button
                    type="button"
                    onClick={() => setBanModalPerson(null)}
                    className="px-3.5 py-1.5 text-xs font-semibold text-slate-700 bg-white border border-slate-300 rounded"
                  >
                    {AR.common.cancel}
                  </button>
                  <button
                    type="submit"
                    className={`px-4 py-1.5 text-xs font-semibold text-white rounded ${
                      banModalPerson.isBannedFromRehire
                        ? 'bg-emerald-700 hover:bg-emerald-800'
                        : 'bg-red-700 hover:bg-red-800'
                    }`}
                  >
                    {AR.common.confirm}
                  </button>
                </div>
              </form>
            </div>
          </div>
        )}

        {/* End Service Modal (uses shared endPeriod) */}
        {endServicePeriod && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4">
            <div className="w-full max-w-lg bg-white border border-slate-300 rounded-md shadow-xl overflow-hidden">
              <div className="px-4 py-3 bg-slate-50 border-b border-slate-200 flex items-center justify-between">
                <h3 className="text-sm font-bold text-slate-900">
                  {AR.people.profile.endServiceModal.titlePrefix}{' '}
                  {endServicePeriod.employeeCode}
                </h3>
                <button
                  type="button"
                  onClick={() => {
                    setEndServicePeriod(null);
                    setCompletedEndServicePeriodId(null);
                  }}
                  className="p-1 text-slate-500 hover:text-slate-900"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
              {completedEndServicePeriodId === endServicePeriod.id ? (
                <div className="p-4 space-y-4">
                  <div className="p-3 bg-emerald-50 border border-emerald-200 rounded flex items-start gap-2.5 text-xs text-emerald-950">
                    <CheckCircle2 className="w-4 h-4 text-emerald-700 shrink-0 mt-0.5" />
                    <div className="space-y-0.5">
                      <div className="font-bold">
                        {AR.people.profile.endServiceModal.savedSuccessTitle}
                      </div>
                      <p className="text-emerald-900">
                        {AR.people.profile.endServiceModal.savedSuccessHint}
                      </p>
                    </div>
                  </div>
                  <div className="flex flex-wrap justify-end gap-2 pt-1">
                    <button
                      type="button"
                      onClick={() => {
                        setEndServicePeriod(null);
                        setCompletedEndServicePeriodId(null);
                      }}
                      className="px-3.5 py-1.5 text-xs font-semibold text-slate-700 bg-white border border-slate-300 rounded"
                    >
                      {AR.common.close}
                    </button>
                    <button
                      type="button"
                      data-post-exit-docs-return="true"
                      onClick={() => {
                        const targetId = completedEndServicePeriodId;
                        setEndServicePeriod(null);
                        setCompletedEndServicePeriodId(null);
                        setDocsReturnPeriodId(targetId);
                      }}
                      className="inline-flex items-center gap-1.5 px-4 py-1.5 text-xs font-semibold text-white bg-[#14476B] hover:bg-[#0F3856] rounded"
                    >
                      <FileText className="w-3.5 h-3.5" />
                      <span>{AR.people.profile.docsReturnButton}</span>
                    </button>
                  </div>
                </div>
              ) : (
              <form onSubmit={handleEndServiceSubmit} className="p-4 space-y-3.5">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">
                      {AR.people.profile.endServiceModal.exitDateLabel}
                    </label>
                    <input
                      type="date"
                      value={exitDate}
                      onChange={(e) => {
                        setExitDate(e.target.value);
                        setEndServiceError('');
                      }}
                      className="w-full px-3 py-1.5 text-sm tabular-nums border border-slate-300 rounded focus:border-[#14476B] focus:outline-none"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">
                      {AR.people.profile.endServiceModal.exitReasonLabel}
                    </label>
                    <select
                      value={exitReason}
                      onChange={(e) => setExitReason(e.target.value)}
                      className="w-full px-3 py-1.5 text-sm bg-white border border-slate-300 rounded focus:border-[#14476B] focus:outline-none"
                    >
                      {db.settings.exitReasons.map((reason) => (
                        <option key={reason} value={reason}>
                          {reason}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    {AR.people.profile.endServiceModal.exitNoteLabel}
                  </label>
                  <textarea
                    rows={2}
                    value={exitNote}
                    onChange={(e) => setExitNote(e.target.value)}
                    placeholder={AR.people.profile.endServiceModal.exitNotePlaceholder}
                    className="w-full px-3 py-1.5 text-sm border border-slate-300 rounded focus:border-[#14476B] focus:outline-none"
                  />
                </div>

                <div className="pt-2 border-t border-slate-200 space-y-2">
                  <label className="inline-flex items-center gap-2 text-xs font-medium text-red-800 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={banOnExit}
                      onChange={(e) => setBanOnExit(e.target.checked)}
                      className="w-3.5 h-3.5 rounded border-slate-300 text-red-700"
                    />
                    <span>
                      {pickGendered('peopleEndServiceBanLabel', selectedPersonGender)}
                    </span>
                  </label>
                  {banOnExit && (
                    <input
                      type="text"
                      value={banOnExitReason}
                      onChange={(e) => setBanOnExitReason(e.target.value)}
                      placeholder={
                        AR.people.profile.endServiceModal.banOnExitReasonPlaceholder
                      }
                      className="w-full px-3 py-1.5 text-sm border border-red-300 rounded focus:outline-none"
                    />
                  )}
                </div>

                {endServiceError && (
                  <p className="text-xs font-medium text-red-700">{endServiceError}</p>
                )}

                <div className="flex justify-end gap-2 pt-1">
                  <button
                    type="button"
                    onClick={() => {
                      setEndServicePeriod(null);
                      setCompletedEndServicePeriodId(null);
                    }}
                    className="px-3.5 py-1.5 text-xs font-semibold text-slate-700 bg-white border border-slate-300 rounded"
                  >
                    {AR.common.cancel}
                  </button>
                  <button
                    type="submit"
                    className="px-4 py-1.5 text-xs font-semibold text-white bg-red-700 hover:bg-red-800 rounded"
                  >
                    {AR.people.profile.endServiceModal.submitButton}
                  </button>
                </div>
              </form>
              )}
            </div>
          </div>
        )}

        {/* Quick Complete Missing Fields Modal */}
        {quickCompleteTarget && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4">
            <div className="w-full max-w-xl max-h-[90vh] flex flex-col bg-white border border-slate-300 rounded-md shadow-xl overflow-hidden">
              <div className="px-5 py-3.5 bg-amber-50 border-b border-amber-200 flex items-center justify-between shrink-0">
                <div>
                  <h3 className="text-sm font-bold text-slate-900">
                    {AR.people.profile.quickCompleteTitle} —{' '}
                    {quickCompleteTarget.person.fullNameAr}
                  </h3>
                  <p className="text-[11px] text-amber-900 mt-0.5">
                    {pickGendered(
                      'peopleQuickCompleteHint',
                      resolvePersonGender(quickCompleteTarget.person)
                    )}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setQuickCompleteTarget(null)}
                  className="p-1 text-slate-500 hover:text-slate-900"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <form
                onSubmit={handleSaveQuickComplete}
                className="p-5 space-y-3.5 overflow-y-auto"
              >
                {quickCompleteTarget.missing.missingKeys.length === 0 ? (
                  <p className="text-xs text-slate-600">
                    {AR.people.profile.quickCompleteEmpty}
                  </p>
                ) : (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    {quickCompleteTarget.missing.missingKeys.includes('identity') &&
                      (quickCompleteTarget.person.nationalityType === 'egyptian' ? (
                        <div className="sm:col-span-2">
                          <label className="block text-xs font-semibold text-slate-700 mb-1">
                            {AR.hiring.nationalIdLabel}
                          </label>
                          <input
                            type="text"
                            maxLength={14}
                            value={quickForm.nationalId}
                            onChange={(e) =>
                              setQuickForm({ ...quickForm, nationalId: e.target.value })
                            }
                            placeholder={AR.hiring.nationalIdPlaceholder}
                            className="w-full px-3 py-1.5 text-sm font-mono tabular-nums ltr-field text-right border border-slate-300 rounded focus:border-[#14476B] focus:outline-none"
                          />
                        </div>
                      ) : (
                        <>
                          <div>
                            <label className="block text-xs font-semibold text-slate-700 mb-1">
                              {AR.hiring.passportNumberLabel}
                            </label>
                            <input
                              type="text"
                              value={quickForm.passportNumber}
                              onChange={(e) =>
                                setQuickForm({
                                  ...quickForm,
                                  passportNumber: e.target.value,
                                })
                              }
                              className="w-full px-3 py-1.5 text-sm font-mono ltr-field text-right border border-slate-300 rounded focus:border-[#14476B] focus:outline-none"
                            />
                          </div>
                          <div>
                            <label className="block text-xs font-semibold text-slate-700 mb-1">
                              {AR.hiring.passportCountryLabel}
                            </label>
                            <input
                              type="text"
                              value={quickForm.passportCountry}
                              onChange={(e) =>
                                setQuickForm({
                                  ...quickForm,
                                  passportCountry: e.target.value,
                                })
                              }
                              className="w-full px-3 py-1.5 text-sm border border-slate-300 rounded focus:border-[#14476B] focus:outline-none"
                            />
                          </div>
                        </>
                      ))}

                    {quickCompleteTarget.missing.missingKeys.includes('phone') && (
                      <div>
                        <label className="block text-xs font-semibold text-slate-700 mb-1">
                          {AR.hiring.phoneLabel}
                        </label>
                        <input
                          type="text"
                          value={quickForm.phone}
                          onChange={(e) =>
                            setQuickForm({ ...quickForm, phone: e.target.value })
                          }
                          placeholder={AR.hiring.phonePlaceholder}
                          className="w-full px-3 py-1.5 text-sm tabular-nums ltr-field text-right border border-slate-300 rounded focus:border-[#14476B] focus:outline-none"
                        />
                      </div>
                    )}

                    {quickCompleteTarget.missing.missingKeys.includes('station') && (
                      <div>
                        <label className="block text-xs font-semibold text-slate-700 mb-1">
                          {AR.hiring.stationLabel}
                        </label>
                        <select
                          value={quickForm.station}
                          onChange={(e) =>
                            setQuickForm({ ...quickForm, station: e.target.value })
                          }
                          className="w-full px-3 py-1.5 text-sm bg-white border border-slate-300 rounded focus:border-[#14476B] focus:outline-none"
                        >
                          <option value="">{AR.hiring.stationSelectDefault}</option>
                          {db.settings.stations.map((s) => (
                            <option key={s} value={s}>
                              {s}
                            </option>
                          ))}
                        </select>
                      </div>
                    )}

                    {quickCompleteTarget.missing.missingKeys.includes('address') && (
                      <div className="sm:col-span-2">
                        <label className="block text-xs font-semibold text-slate-700 mb-1">
                          {AR.hiring.addressLabel}
                        </label>
                        <input
                          type="text"
                          value={quickForm.address}
                          onChange={(e) =>
                            setQuickForm({ ...quickForm, address: e.target.value })
                          }
                          placeholder={AR.hiring.addressPlaceholder}
                          className="w-full px-3 py-1.5 text-sm border border-slate-300 rounded focus:border-[#14476B] focus:outline-none"
                        />
                      </div>
                    )}

                    {quickCompleteTarget.missing.missingKeys.includes('gender') && (
                      <div>
                        <label className="block text-xs font-semibold text-slate-700 mb-1">
                          {AR.hiring.genderLabel}
                        </label>
                        <select
                          value={quickForm.gender}
                          onChange={(e) =>
                            setQuickForm({
                              ...quickForm,
                              gender: e.target.value as GenderType | '',
                            })
                          }
                          className="w-full px-3 py-1.5 text-sm bg-white border border-slate-300 rounded focus:border-[#14476B] focus:outline-none"
                        >
                          <option value="">{AR.hiring.genderSelectDefault}</option>
                          {AR.hiring.genderOptions.map((g) => (
                            <option key={g} value={g}>
                              {g}
                            </option>
                          ))}
                        </select>
                      </div>
                    )}

                    {quickCompleteTarget.missing.missingKeys.includes('religion') && (
                      <div>
                        <label className="block text-xs font-semibold text-slate-700 mb-1">
                          {AR.hiring.religionLabel}
                        </label>
                        <select
                          value={quickForm.religion}
                          onChange={(e) =>
                            setQuickForm({
                              ...quickForm,
                              religion: e.target.value as ReligionType | '',
                            })
                          }
                          className="w-full px-3 py-1.5 text-sm bg-white border border-slate-300 rounded focus:border-[#14476B] focus:outline-none"
                        >
                          <option value="">{AR.hiring.religionSelectDefault}</option>
                          {quickReligionOptions.map((r) => (
                            <option key={r} value={r}>
                              {r}
                            </option>
                          ))}
                        </select>
                      </div>
                    )}

                    {quickCompleteTarget.missing.missingKeys.includes('startDate') && (
                      <div>
                        <label className="block text-xs font-semibold text-slate-700 mb-1">
                          {AR.people.profile.quickCompleteStartDateLabel}
                        </label>
                        <input
                          type="date"
                          value={quickForm.actualStartDate}
                          onChange={(e) =>
                            setQuickForm({
                              ...quickForm,
                              actualStartDate: e.target.value,
                            })
                          }
                          className="w-full px-3 py-1.5 text-sm tabular-nums border border-slate-300 rounded focus:border-[#14476B] focus:outline-none"
                        />
                      </div>
                    )}

                    {quickCompleteTarget.missing.missingKeys.includes('department') && (
                      <div>
                        <label className="block text-xs font-semibold text-slate-700 mb-1">
                          {AR.people.profile.quickCompleteDeptLabel}
                        </label>
                        <select
                          value={quickForm.department}
                          onChange={(e) =>
                            setQuickForm({ ...quickForm, department: e.target.value })
                          }
                          className="w-full px-3 py-1.5 text-sm bg-white border border-slate-300 rounded focus:border-[#14476B] focus:outline-none"
                        >
                          <option value="">{AR.workflow.departmentSelectDefault}</option>
                          {db.settings.departments.map((d) => (
                            <option key={d} value={d}>
                              {d}
                            </option>
                          ))}
                        </select>
                      </div>
                    )}

                    {quickCompleteTarget.missing.missingKeys.includes('jobTitle') && (
                      <div>
                        <label className="block text-xs font-semibold text-slate-700 mb-1">
                          {AR.people.profile.quickCompleteJobLabel}
                        </label>
                        <select
                          value={quickForm.jobTitle}
                          onChange={(e) =>
                            setQuickForm({ ...quickForm, jobTitle: e.target.value })
                          }
                          className="w-full px-3 py-1.5 text-sm bg-white border border-slate-300 rounded focus:border-[#14476B] focus:outline-none"
                        >
                          <option value="">{AR.workflow.jobTitleSelectDefault}</option>
                          {db.settings.jobTitles.map((j) => (
                            <option key={j} value={j}>
                              {j}
                            </option>
                          ))}
                        </select>
                      </div>
                    )}
                  </div>
                )}

                {quickError && (
                  <p className="text-xs font-semibold text-red-700">{quickError}</p>
                )}

                <div className="flex justify-end gap-2 pt-2 border-t border-slate-200">
                  <button
                    type="button"
                    onClick={() => setQuickCompleteTarget(null)}
                    className="px-3.5 py-1.5 text-xs font-semibold text-slate-700 bg-white border border-slate-300 rounded"
                  >
                    {AR.common.cancel}
                  </button>
                  <button
                    type="submit"
                    disabled={isSavingQuick}
                    className="px-4 py-1.5 text-xs font-semibold text-white bg-[#14476B] hover:bg-[#0F3856] rounded disabled:opacity-50"
                  >
                    {isSavingQuick ? AR.common.saving : AR.common.saveChanges}
                  </button>
                </div>
              </form>
            </div>
          </div>
        )}

        {/* Attachment Preview */}
        {previewImage && (
          <div
            className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/75 p-4"
            onClick={() => setPreviewImage(null)}
          >
            <div
              className="max-w-3xl w-full bg-white rounded-md overflow-hidden shadow-2xl"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="px-4 py-2.5 bg-slate-50 border-b border-slate-200 flex items-center justify-between">
                <span className="text-xs font-semibold text-slate-800">
                  {previewImage.fileName}
                </span>
                <button
                  type="button"
                  onClick={() => setPreviewImage(null)}
                  className="p-1 text-slate-500 hover:text-slate-900"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
              <div className="p-3 bg-slate-900 flex items-center justify-center max-h-[80vh] overflow-auto">
                <img
                  src={previewImage.dataUrl}
                  alt={previewImage.fileName}
                  className="max-w-full max-h-[72vh] object-contain"
                />
              </div>
            </div>
          </div>
        )}
        {/* Safe Delete Confirmation Modal (Person or Application) */}
        {deleteModalTarget && (
          <DeleteConfirmationModal
            isOpen={Boolean(deleteModalTarget)}
            kind={deleteModalTarget.kind}
            summaryLine={
              deleteModalTarget.kind === 'person'
                ? `${AR.people.profile.deleteModal.personSummaryPrefix} (${deleteModalTarget.appsCount} طلب / ${deleteModalTarget.periodsCount} فترة / ${deleteModalTarget.attachmentsCount} مرفق)`
                : `${AR.people.profile.deleteModal.appSummaryPrefix} (${deleteModalTarget.attachmentsCount} مرفق)`
            }
            periodsWarningText={
              deleteModalTarget.kind === 'person'
                ? deleteModalTarget.periodsCount > 0
                  ? `${AR.people.profile.deleteModal.periodsWarningPrefix} ${deleteModalTarget.periodsCount} ${AR.people.profile.deleteModal.periodsWarningMiddle} ${deleteModalTarget.codesSummary} ${AR.people.profile.deleteModal.periodsWarningSuffix}`
                  : undefined
                : deleteModalTarget.linkedCode
                  ? `${AR.people.profile.deleteModal.periodsWarningPrefix} 1 ${AR.people.profile.deleteModal.periodsWarningMiddle} ${deleteModalTarget.linkedCode} ${AR.people.profile.deleteModal.periodsWarningSuffix}`
                  : undefined
            }
            confirmPrompt={
              deleteModalTarget.kind === 'person'
                ? deleteModalTarget.confirmPrompt
                : AR.people.profile.deleteModal.confirmPromptAppNumber
            }
            requiredMatchValue={
              deleteModalTarget.kind === 'person'
                ? deleteModalTarget.requiredMatchValue
                : deleteModalTarget.application.applicationNumber
            }
            isSubmitting={isDeletingTarget}
            errorMessage={deleteTargetError}
            onCancel={() => {
              if (!isDeletingTarget) {
                setDeleteModalTarget(null);
                setDeleteTargetError(null);
              }
            }}
            onConfirm={async (reason) => {
              if (isReadOnly || !deleteModalTarget) return;
              setIsDeletingTarget(true);
              setDeleteTargetError(null);
              try {
                if (deleteModalTarget.kind === 'person') {
                  const { nextDb } = softDeletePerson(db, {
                    personId: deleteModalTarget.person.id,
                    reason,
                    isReadOnly,
                  });
                  await onCommitDatabase(nextDb);
                  setDeleteModalTarget(null);
                  setActiveWorkflowAppId(null);
                  setDocsModeByAppId({});
                  setEditingJobApp(null);
                  setDocsReturnPeriodId(null);
                  setCompletedEndServicePeriodId(null);
                  onSelectPerson(null);
                } else {
                  const { nextDb } = softDeleteApplication(db, {
                    applicationId: deleteModalTarget.application.id,
                    reason,
                    isReadOnly,
                  });
                  await onCommitDatabase(nextDb);
                  if (activeWorkflowAppId === deleteModalTarget.application.id) {
                    setActiveWorkflowAppId(null);
                  }
                  if (editingJobApp?.id === deleteModalTarget.application.id) {
                    setEditingJobApp(null);
                  }
                  setDeleteModalTarget(null);
                }
              } catch (err) {
                setDeleteTargetError(
                  err instanceof Error ? err.message : 'تعذر نقل السجل إلى سلة المحذوفات.'
                );
              } finally {
                setIsDeletingTarget(false);
              }
            }}
          />
        )}
        {editingJobApp && (
          <ApplicationEditModal
            isOpen={Boolean(editingJobApp)}
            db={db}
            application={editingJobApp}
            isReadOnly={isReadOnly}
            onClose={() => setEditingJobApp(null)}
            onCommitDatabase={onCommitDatabase}
          />
        )}
        {docsReturnPeriodId &&
          (() => {
            const targetPeriod = db.employmentPeriods.find(
              (p) => p.id === docsReturnPeriodId
            );
            const targetPerson = targetPeriod
              ? db.people.find((p) => p.id === targetPeriod.personId)
              : undefined;
            if (!targetPeriod || !targetPerson || targetPeriod.status !== 'منتهي') {
              return null;
            }
            return (
              <DocsReturnModal
                db={db}
                person={targetPerson}
                period={targetPeriod}
                isReadOnly={isReadOnly}
                onCommitDatabase={onCommitDatabase}
                onClose={() => setDocsReturnPeriodId(null)}
              />
            );
          })()}
      </div>
    );
  }

  // List & Search View
  return (
    <div className="space-y-3.5 max-w-6xl">
      <section className="bg-white border border-slate-200 rounded-md p-3.5 space-y-3">
        <div className="flex flex-wrap items-center gap-2.5">
          <div className="relative flex-1 min-w-[260px]">
            <Search className="w-4 h-4 text-slate-400 absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder={AR.people.searchPlaceholder}
              className="w-full pr-9 pl-3 py-2 text-sm bg-white border border-slate-300 rounded focus:outline-none focus:border-[#14476B] focus:ring-2 focus:ring-[#14476B]/20"
            />
          </div>

          <button
            type="button"
            onClick={onNavigateToNewHiring}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-[#14476B] hover:bg-[#0F3856] rounded transition-colors whitespace-nowrap"
          >
            <UserPlus className="w-4 h-4" />
            <span>{AR.people.newHiringButton}</span>
          </button>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2.5">
          <div className="flex flex-wrap items-center gap-1 p-1 bg-slate-100 rounded border border-slate-200 w-fit">
            {(
              [
                { id: 'all', label: AR.people.filters.all },
                { id: 'active', label: AR.people.filters.active },
                {
                  id: 'missing_docs',
                  label: AR.people.filters.missingDocs,
                  count: missingDocsWorkers.length,
                },
                { id: 'new_apps', label: AR.people.filters.newApps },
                { id: 'approved_apps', label: AR.people.filters.approvedApps },
                { id: 'returning', label: AR.people.filters.returning },
                { id: 'banned', label: AR.people.filters.banned },
                { id: 'archived', label: AR.people.filters.archived },
              ] as Array<{ id: PeopleFilter; label: string; count?: number }>
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                data-people-filter-tab={tab.id}
                onClick={() => setFilter(tab.id)}
                className={`inline-flex items-center gap-1.5 px-3 py-1 text-xs font-medium rounded transition-colors whitespace-nowrap ${
                  filter === tab.id
                    ? 'bg-white text-[#14476B] shadow-xs font-bold'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                <span>{tab.label}</span>
                {typeof tab.count === 'number' && (
                  <span
                    className={`px-1.5 py-0.2 text-[10px] font-bold rounded tabular-nums ${
                      tab.count > 0
                        ? 'bg-amber-100 text-amber-900 border border-amber-300'
                        : 'bg-slate-200 text-slate-600'
                    }`}
                  >
                    {tab.count}
                  </span>
                )}
              </button>
            ))}
          </div>

          {/* Quick filter chips: Religion, Gender, Category */}
          {filter !== 'missing_docs' && (
          <div className="flex flex-wrap items-center gap-3 text-xs">
            <div className="flex flex-wrap items-center gap-1">
              <span className="text-slate-600 font-semibold ml-1">
                {AR.people.filters.religionLabel}
              </span>
              {(['all', ...AR.hiring.religionOptions] as const).map((r) => (
                <button
                  key={r}
                  type="button"
                  onClick={() => setReligionFilter(r)}
                  className={`px-2 py-0.5 rounded border transition-colors ${
                    religionFilter === r
                      ? 'bg-[#14476B] text-white border-[#14476B] font-semibold'
                      : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-50'
                  }`}
                >
                  {r === 'all' ? AR.people.filters.religionAll : r}
                </button>
              ))}
            </div>

            <div className="flex flex-wrap items-center gap-1">
              <span className="text-slate-600 font-semibold ml-1">
                {AR.people.filters.genderLabel}
              </span>
              {(['all', ...AR.hiring.genderOptions] as const).map((g) => (
                <button
                  key={g}
                  type="button"
                  onClick={() => setGenderFilter(g)}
                  className={`px-2 py-0.5 rounded border transition-colors ${
                    genderFilter === g
                      ? 'bg-[#14476B] text-white border-[#14476B] font-semibold'
                      : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-50'
                  }`}
                >
                  {g === 'all' ? AR.people.filters.genderAll : g}
                </button>
              ))}
            </div>

            <div className="flex flex-wrap items-center gap-1">
              <span className="text-slate-600 font-semibold ml-1">
                {AR.people.filters.categoryLabel}
              </span>
              {(['all', ...AR.hiring.categoryOptions] as const).map((cat) => (
                <button
                  key={cat}
                  type="button"
                  onClick={() => setCategoryFilter(cat)}
                  className={`px-2 py-0.5 rounded border transition-colors ${
                    categoryFilter === cat
                      ? 'bg-[#14476B] text-white border-[#14476B] font-semibold'
                      : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-50'
                  }`}
                >
                  {cat === 'all' ? AR.people.filters.categoryAll : cat}
                </button>
              ))}
            </div>

            <div className="flex flex-wrap items-center gap-1.5 border-r border-slate-200 pr-2.5">
              <label
                htmlFor="people-sort-key"
                className="text-slate-600 font-semibold whitespace-nowrap"
              >
                {AR.people.sort.label}
              </label>
              <select
                id="people-sort-key"
                value={sortKey}
                onChange={(e) => setSortKey(e.target.value as PeopleSortKey)}
                className="px-2 py-0.5 text-xs font-semibold text-slate-800 bg-white border border-slate-300 rounded focus:outline-none focus:border-[#14476B]"
              >
                <option value="name">{AR.people.sort.byName}</option>
                <option value="code">{AR.people.sort.byCode}</option>
                <option value="regDate">{AR.people.sort.byRegDate}</option>
                <option value="startDate">{AR.people.sort.byStartDate}</option>
              </select>
              <button
                type="button"
                onClick={() => setSortDir((prev) => (prev === 'asc' ? 'desc' : 'asc'))}
                aria-label={sortDir === 'asc' ? AR.people.sort.asc : AR.people.sort.desc}
                className="inline-flex items-center gap-1 px-2 py-0.5 rounded border border-slate-300 bg-white text-slate-700 hover:bg-slate-50 font-semibold whitespace-nowrap transition-colors"
              >
                {sortDir === 'asc' ? (
                  <ArrowUp className="w-3 h-3 text-[#14476B]" />
                ) : (
                  <ArrowDown className="w-3 h-3 text-[#14476B]" />
                )}
                <span>
                  {sortDir === 'asc' ? AR.people.sort.asc : AR.people.sort.desc}
                </span>
              </button>
            </div>
          </div>
          )}
        </div>
      </section>

      <section className="bg-white border border-slate-200 rounded-md overflow-hidden">
        {filter === 'missing_docs' ? (
          <div data-missing-docs-view="true">
            <div className="px-4 py-3 bg-slate-50 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="text-xs font-bold text-slate-900">
                  {AR.people.missingDocsTable.title} ({filteredMissingDocsWorkers.length})
                </h2>
                <p className="text-[11px] text-slate-600 mt-0.5">
                  {AR.people.missingDocsTable.subtitle}
                </p>
              </div>
            </div>
            {filteredMissingDocsWorkers.length === 0 ? (
              <div className="p-8 text-center space-y-1.5">
                <div className="text-sm font-bold text-slate-800">
                  {searchQuery.trim()
                    ? AR.people.emptyState.noMatchTitle
                    : AR.people.missingDocsTable.emptyTitle}
                </div>
                <p className="text-xs text-slate-500">
                  {searchQuery.trim()
                    ? AR.people.emptyState.noMatchHint
                    : AR.people.missingDocsTable.emptyHint}
                </p>
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table
                  data-missing-docs-table="true"
                  className="w-full text-xs text-right"
                >
                  <thead className="bg-slate-100 border-b border-slate-200 text-slate-700">
                    <tr>
                      <th className="px-3.5 py-2.5 font-semibold whitespace-nowrap">
                        {AR.people.missingDocsTable.colCode}
                      </th>
                      <th className="px-3.5 py-2.5 font-semibold whitespace-nowrap">
                        {AR.people.missingDocsTable.colName}
                      </th>
                      <th className="px-3.5 py-2.5 font-semibold whitespace-nowrap">
                        {AR.people.missingDocsTable.colCount}
                      </th>
                      <th className="px-3.5 py-2.5 font-semibold">
                        {AR.people.missingDocsTable.colItems}
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200">
                    {filteredMissingDocsWorkers.map((row) => (
                      <tr key={row.periodId} className="hover:bg-slate-50">
                        <td className="px-3.5 py-2.5 font-mono tabular-nums font-bold text-[#14476B] whitespace-nowrap">
                          {row.employeeCode}
                        </td>
                        <td className="px-3.5 py-2.5 font-semibold text-slate-900 whitespace-nowrap">
                          <button
                            type="button"
                            onClick={() => onSelectPerson(row.personId)}
                            className="text-right text-[#14476B] hover:underline font-bold"
                          >
                            {row.fullNameAr}
                          </button>
                        </td>
                        <td className="px-3.5 py-2.5 tabular-nums whitespace-nowrap">
                          <span className="inline-block px-2 py-0.5 text-[11px] font-bold bg-amber-50 text-amber-900 border border-amber-300 rounded">
                            {row.missingCount} {AR.people.missingDocsTable.itemUnit}
                          </span>
                        </td>
                        <td className="px-3.5 py-2.5 text-slate-800 leading-relaxed">
                          {row.missingLabels.join('، ')}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        ) : filteredPeople.length === 0 ? (
          <div className="p-8 text-center space-y-2.5">
            <div className="text-sm font-bold text-slate-800">
              {db.people.length === 0
                ? AR.people.emptyState.noDataTitle
                : AR.people.emptyState.noMatchTitle}
            </div>
            <p className="text-xs text-slate-500 max-w-md mx-auto">
              {db.people.length === 0
                ? AR.people.emptyState.noDataHint
                : AR.people.emptyState.noMatchHint}
            </p>
            {db.people.length === 0 && (
              <div className="pt-1">
                <button
                  type="button"
                  onClick={onNavigateToNewHiring}
                  className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-[#14476B] hover:bg-[#0F3856] rounded transition-colors"
                >
                  <UserPlus className="w-4 h-4" />
                  <span>{AR.people.emptyState.firstApplicantButton}</span>
                </button>
              </div>
            )}
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-xs text-right">
              <thead className="bg-slate-100 border-b border-slate-200 text-slate-700">
                <tr>
                  <th className="px-3.5 py-2.5 font-semibold">{AR.people.table.colName}</th>
                  <th className="px-3.5 py-2.5 font-semibold">{AR.people.table.colIdentity}</th>
                  <th className="px-3.5 py-2.5 font-semibold">{AR.people.table.colPhone}</th>
                  <th className="px-3.5 py-2.5 font-semibold">{AR.people.table.colCode}</th>
                  <th className="px-3.5 py-2.5 font-semibold whitespace-nowrap">
                    {AR.people.table.colRegDate}
                  </th>
                  <th className="px-3.5 py-2.5 font-semibold whitespace-nowrap">
                    {AR.people.table.colStartDate}
                  </th>
                  <th className="px-3.5 py-2.5 font-semibold">{AR.people.table.colCounts}</th>
                  <th className="px-3.5 py-2.5 font-semibold">{AR.people.table.colStatus}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {filteredPeople.map((person) => {
                  const personPeriods = periodsByPerson.get(person.id) || [];
                  const personApps = appsByPerson.get(person.id) || [];
                  const metrics =
                    metricsByPerson.get(person.id) ||
                    extractPersonSortMetrics(person, personPeriods, personApps);
                  const {
                    activePeriod,
                    latestPeriod,
                    latestApp,
                    earliestRegDate,
                    latestStartDate,
                  } = metrics;
                  const rowMissing = missingInfoByPerson.get(person.id);
                  const rowGender = resolvePersonGender(person);

                  return (
                    <tr
                      key={person.id}
                      onClick={() => onSelectPerson(person.id)}
                      className="hover:bg-slate-50 cursor-pointer transition-colors"
                    >
                      <td className="px-3.5 py-2">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="font-semibold text-slate-900">
                            {person.fullNameAr}
                          </span>
                          {personUnderPracticalTest(db, person.id) && (
                            <span className="px-2 py-0.5 text-[11px] font-semibold bg-amber-50 text-amber-800 border border-amber-300 rounded">
                              {AR.people.table.underPracticalTestBadge}
                            </span>
                          )}
                        </div>
                        {person.fullNameEn && (
                          <div className="text-[11px] text-slate-500 ltr-field text-right">
                            {person.fullNameEn}
                          </div>
                        )}
                      </td>
                      <td className="px-3.5 py-2 font-mono tabular-nums text-slate-700">
                        <span className="ltr-field">{formatIdentityDisplay(person)}</span>
                      </td>
                      <td className="px-3.5 py-2 tabular-nums text-slate-700">
                        <span className="ltr-field">{person.phone || AR.common.dash}</span>
                      </td>
                      <td className="px-3.5 py-2 font-mono tabular-nums">
                        {activePeriod ? (
                          <span className="inline-flex items-center gap-1 font-bold text-[#14476B]">
                            <span>{activePeriod.employeeCode}</span>
                            {(() => {
                              const trashedMatches = findTrashedItemsByEmployeeCode(
                                db,
                                activePeriod.employeeCode
                              );
                              if (trashedMatches.length === 0) return null;
                              const tooltip = `${AR.people.profile.trashedCodeTooltipPrefix} ${trashedMatches
                                .map((m) => m.payload?.primaryLabel || m.snapshot)
                                .join(' | ')}`;
                              return (
                                <span
                                  title={tooltip}
                                  aria-label={tooltip}
                                  className="inline-flex items-center text-sky-700 cursor-help"
                                >
                                  <Info className="w-3.5 h-3.5" />
                                </span>
                              );
                            })()}
                          </span>
                        ) : latestPeriod ? (
                          <span className="text-slate-500">
                            {latestPeriod.employeeCode} {AR.people.table.previousCodeTag}
                          </span>
                        ) : (
                          <span className="text-slate-400">{AR.common.dash}</span>
                        )}
                      </td>
                      <td className="px-3.5 py-2 whitespace-nowrap tabular-nums text-slate-700">
                        {earliestRegDate ? (
                          formatDateDDMMYYYY(earliestRegDate)
                        ) : (
                          <span className="text-slate-400">{AR.common.dash}</span>
                        )}
                      </td>
                      <td className="px-3.5 py-2 whitespace-nowrap tabular-nums text-slate-700">
                        {latestStartDate ? (
                          formatDateDDMMYYYY(latestStartDate)
                        ) : (
                          <span className="text-slate-400">{AR.common.dash}</span>
                        )}
                      </td>
                      <td className="px-3.5 py-2 tabular-nums text-slate-700">
                        <span>
                          {personPeriods.length} {AR.people.table.periodUnit}
                        </span>
                        <span className="mx-1.5 text-slate-300" aria-hidden="true">·</span>
                        <span>
                          {personApps.length} {AR.people.table.appUnit}
                        </span>
                      </td>
                      <td className="px-3.5 py-2">
                        <div className="flex flex-wrap items-center gap-1.5 text-[11px] font-semibold">
                          {activePeriod ? (
                            <span className="px-2 py-0.5 bg-emerald-50 text-emerald-800 border border-emerald-200 rounded">
                              {AR.people.table.statusActive}
                            </span>
                          ) : person.isQuickExitRecord ? (
                            <span className="px-2 py-0.5 bg-amber-50 text-amber-800 border border-amber-200 rounded">
                              {AR.people.table.quickExitBadge}
                            </span>
                          ) : latestApp ? (
                            <span
                              className={`px-2 py-0.5 rounded border ${getAppBadgeClass(
                                latestApp.status
                              )}`}
                            >
                              {displayStatus(latestApp.status)}
                            </span>
                          ) : (
                            <span className="px-2 py-0.5 bg-slate-100 text-slate-700 border border-slate-200 rounded">
                              {pickGendered('peopleStatusRegistered', rowGender)}
                            </span>
                          )}
                          {rowMissing?.isMissing && (
                            <span
                              title={`${AR.people.table.missingTooltipPrefix} ${rowMissing.missingLabels.join('، ')}`}
                              className="px-2 py-0.5 bg-amber-50 text-amber-800 border border-amber-300 rounded"
                            >
                              {AR.people.table.missingDataBadge}
                            </span>
                          )}
                          {person.isBannedFromRehire && (
                            <span className="px-2 py-0.5 bg-red-50 text-red-800 border border-red-200 rounded">
                              {pickGendered('peopleBannedBadge', rowGender)}
                            </span>
                          )}
                          {person.archived && (
                            <span className="px-2 py-0.5 bg-slate-200 text-slate-700 border border-slate-300 rounded">
                              {pickGendered('peopleArchivedBadge', rowGender)}
                            </span>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
};
