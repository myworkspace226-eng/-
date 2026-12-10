import React, { useState, useMemo, useEffect } from 'react';
import {
  Search,
  AlertTriangle,
  ShieldAlert,
  History,
  CheckCircle2,
  Upload,
  Trash2,
  UserCheck,
  UserPlus,
  RotateCcw,
} from 'lucide-react';
import {
  ApplicationCategory,
  ApplicationKind,
  ApplicationRecord,
  AttachmentRecord,
  AuditLogRecord,
  DocumentChecklistItem,
  GenderType,
  MaritalStatusType,
  MilitaryStatusType,
  NationalityType,
  PersonRecord,
  PrintexDatabase,
  ReligionType,
} from '../types/hr';
import {
  findPersonByIdentity,
  formatIdentityDisplay,
  generateId,
  generateNextApplicationNumber,
  getTodayISO,
  normalizeMaritalForGender,
  parseEgyptianNationalId,
  pickGendered,
  resolveMaritalOptions,
  validateNationalId,
  validatePassport,
  validatePhone,
} from '../utils/validation';
import {
  deriveGenderFromEgyptianId,
  isMilitaryRequired,
} from '../utils/printFormatters';
import { compressImageToJpeg } from '../utils/imageCompression';
import { inferApplicationKind } from '../services/hrOperations';
import { storageService } from '../services/storageService';
import { PersonHistoryModal } from './PersonHistoryModal';
import { ApplicationWorkflowPanel } from './ApplicationWorkflowPanel';
import { PrintActionBar } from './forms/PrintActionBar';
import { AR } from '../strings/ar';

interface NewHiringScreenProps {
  db: PrintexDatabase;
  isReadOnly: boolean;
  onCommitDatabase: (nextDb: PrintexDatabase) => Promise<void>;
  onOpenPersonProfile: (personId: string) => void;
}

interface PendingAttachment {
  id: string;
  fileName: string;
  dataUrl: string;
  sizeBytes: number;
  width: number;
  height: number;
}

interface FieldErrors {
  nationalId?: string;
  passportNumber?: string;
  passportCountry?: string;
  fullNameAr?: string;
  phone?: string;
  address?: string;
  station?: string;
  lastSalary?: string;
  registrationDate?: string;
  previousPeriodsCount?: string;
  rehireExceptionNote?: string;
  general?: string;
}

export const NewHiringScreen: React.FC<NewHiringScreenProps> = ({
  db,
  isReadOnly,
  onCommitDatabase,
  onOpenPersonProfile,
}) => {
  const [nationalityType, setNationalityType] = useState<NationalityType>('egyptian');
  const [nationalIdInput, setNationalIdInput] = useState('');
  const [passportNumberInput, setPassportNumberInput] = useState('');
  const [passportCountryInput, setPassportCountryInput] = useState('');
  const [lookupExecuted, setLookupExecuted] = useState(false);
  const [matchedPerson, setMatchedPerson] = useState<PersonRecord | null>(null);
  const [showHistoryModal, setShowHistoryModal] = useState(false);

  const [fullNameAr, setFullNameAr] = useState('');
  const [fullNameEn, setFullNameEn] = useState('');
  const [phone, setPhone] = useState('');
  const [address, setAddress] = useState('');
  const [station, setStation] = useState(db.settings.stations[0] || '');
  const [customStation, setCustomStation] = useState('');
  const [previousJob, setPreviousJob] = useState('');
  const [educationLevel, setEducationLevel] = useState('');
  const [foreignBirthDate, setForeignBirthDate] = useState('');
  const [gender, setGender] = useState<GenderType | ''>('');
  const [maritalStatus, setMaritalStatus] = useState<string>('');
  const [religion, setReligion] = useState<ReligionType | ''>('');
  const [militaryStatus, setMilitaryStatus] = useState<MilitaryStatusType | ''>('');
  const [lastSalary, setLastSalary] = useState('');
  const [personNotes, setPersonNotes] = useState('');
  const [updateExistingContact, setUpdateExistingContact] = useState(false);

  const [registrationDate, setRegistrationDate] = useState(getTodayISO());
  const [applicationKind, setApplicationKind] = useState<ApplicationKind>('new');
  const [kindManuallyOverridden, setKindManuallyOverridden] = useState(false);
  const [manualPreviousPeriodsInput, setManualPreviousPeriodsInput] = useState('');
  const [category, setCategory] = useState<ApplicationCategory | ''>('');
  const [applicantNotes, setApplicantNotes] = useState('');
  const [rehireExceptionNote, setRehireExceptionNote] = useState('');

  const [checklist, setChecklist] = useState<DocumentChecklistItem[]>(() =>
    db.settings.documentItems.map((label, idx) => ({
      key: `doc_${idx}`,
      label,
      status: 'ناقص',
      note: '',
    }))
  );
  const [pendingAttachments, setPendingAttachments] = useState<PendingAttachment[]>([]);
  const [isCompressing, setIsCompressing] = useState(false);
  const [attachmentError, setAttachmentError] = useState<string | null>(null);

  const [errors, setErrors] = useState<FieldErrors>({});
  const [isSaving, setIsSaving] = useState(false);
  const [savedSuccessInfo, setSavedSuccessInfo] = useState<{
    applicationId: string;
    applicationNumber: string;
    personId: string;
    personName: string;
    personGender?: GenderType;
  } | null>(null);

  const parsedNationalId = useMemo(() => {
    if (nationalityType !== 'egyptian') return null;
    const trimmed = nationalIdInput.trim();
    if (!trimmed) return null;
    return parseEgyptianNationalId(trimmed);
  }, [nationalityType, nationalIdInput]);

  const nextApplicationNumber = useMemo(
    () => generateNextApplicationNumber(db.applications, registrationDate),
    [db.applications, registrationDate]
  );

  const matchedPersonPeriods = useMemo(() => {
    if (!matchedPerson) return [];
    return db.employmentPeriods.filter(
      (p) => p.personId === matchedPerson.id && !p.archived
    );
  }, [db.employmentPeriods, matchedPerson]);

  const matchedPersonApplications = useMemo(() => {
    if (!matchedPerson) return [];
    return db.applications.filter(
      (a) => a.personId === matchedPerson.id && !a.archived
    );
  }, [db.applications, matchedPerson]);

  const resetChecklist = () => {
    setChecklist(
      db.settings.documentItems.map((label, idx) => ({
        key: `doc_${idx}`,
        label,
        status: 'ناقص',
        note: '',
      }))
    );
  };

  const derivedEgyptianGender = useMemo(() => {
    if (nationalityType !== 'egyptian') return undefined;
    return deriveGenderFromEgyptianId(nationalIdInput);
  }, [nationalityType, nationalIdInput]);

  const effectiveGender: GenderType | undefined =
    nationalityType === 'egyptian'
      ? derivedEgyptianGender || matchedPerson?.gender
      : gender || undefined;

  const maritalOptions = useMemo(
    () => resolveMaritalOptions(effectiveGender),
    [effectiveGender]
  );

  const inferredKindInfo = useMemo(
    () =>
      inferApplicationKind(db, {
        nationalityType,
        nationalId: nationalIdInput,
        passportNumber: passportNumberInput,
        passportCountry: passportCountryInput,
        personId: matchedPerson?.id,
        referenceDate: registrationDate,
      }),
    [
      db,
      nationalityType,
      nationalIdInput,
      passportNumberInput,
      passportCountryInput,
      matchedPerson?.id,
      registrationDate,
    ]
  );

  useEffect(() => {
    if (!kindManuallyOverridden) {
      setApplicationKind(inferredKindInfo.kind);
    }
  }, [inferredKindInfo.kind, kindManuallyOverridden]);

  useEffect(() => {
    if (effectiveGender) {
      setMaritalStatus((prev) => normalizeMaritalForGender(prev, effectiveGender));
    }
  }, [effectiveGender]);

  const showMilitaryField =
    nationalityType === 'egyptian' && effectiveGender === 'ذكر';

  const resetWholeForm = () => {
    setNationalIdInput('');
    setPassportNumberInput('');
    setPassportCountryInput('');
    setLookupExecuted(false);
    setMatchedPerson(null);
    setFullNameAr('');
    setFullNameEn('');
    setPhone('');
    setAddress('');
    setStation(db.settings.stations[0] || '');
    setCustomStation('');
    setPreviousJob('');
    setEducationLevel('');
    setForeignBirthDate('');
    setGender('');
    setMaritalStatus('');
    setReligion('');
    setMilitaryStatus('');
    setLastSalary('');
    setPersonNotes('');
    setUpdateExistingContact(false);
    setRegistrationDate(getTodayISO());
    setApplicationKind('new');
    setKindManuallyOverridden(false);
    setManualPreviousPeriodsInput('');
    setCategory('');
    setApplicantNotes('');
    setRehireExceptionNote('');
    resetChecklist();
    setPendingAttachments([]);
    setAttachmentError(null);
    setErrors({});
    setSavedSuccessInfo(null);
  };

  const handleIdentitySearch = (e: React.FormEvent) => {
    e.preventDefault();
    setSavedSuccessInfo(null);

    const nextErrors: FieldErrors = {};
    if (nationalityType === 'egyptian') {
      const idErr = validateNationalId(nationalIdInput);
      if (idErr) nextErrors.nationalId = idErr;
    } else {
      const passErr = validatePassport(passportNumberInput, passportCountryInput);
      if (passErr.passportNumber) nextErrors.passportNumber = passErr.passportNumber;
      if (passErr.passportCountry) nextErrors.passportCountry = passErr.passportCountry;
    }

    if (Object.keys(nextErrors).length > 0) {
      setErrors(nextErrors);
      setLookupExecuted(false);
      setMatchedPerson(null);
      return;
    }

    setErrors({});
    const found = findPersonByIdentity(db.people, {
      nationalityType,
      nationalId: nationalIdInput,
      passportNumber: passportNumberInput,
      passportCountry: passportCountryInput,
    });

    setLookupExecuted(true);
    const inferredOnLookup = inferApplicationKind(
      db,
      found
        ? { personId: found.id, referenceDate: registrationDate }
        : {
            nationalityType,
            nationalId: nationalIdInput,
            passportNumber: passportNumberInput,
            passportCountry: passportCountryInput,
            referenceDate: registrationDate,
          }
    );
    setKindManuallyOverridden(false);
    setApplicationKind(inferredOnLookup.kind);
    setManualPreviousPeriodsInput('');
    setRehireExceptionNote('');
    resetChecklist();
    setPendingAttachments([]);
    setAttachmentError(null);

    if (found) {
      setMatchedPerson(found);
      setFullNameAr(found.fullNameAr);
      setFullNameEn(found.fullNameEn);
      setPhone(found.phone);
      setAddress(found.address);
      const isListedStation = db.settings.stations.includes(found.station);
      if (isListedStation) {
        setStation(found.station);
        setCustomStation('');
      } else {
        setStation('__custom__');
        setCustomStation(found.station);
      }
      setPreviousJob(found.previousJob);
      setEducationLevel(found.educationLevel || '');
      setForeignBirthDate(found.birthDate || '');
      const foundGender: GenderType | undefined =
        found.nationalityType === 'egyptian'
          ? deriveGenderFromEgyptianId(found.nationalId) || found.gender
          : found.gender;
      setGender(foundGender || '');
      setMaritalStatus(normalizeMaritalForGender(found.maritalStatus, foundGender));
      setReligion(found.religion || '');
      setMilitaryStatus(
        found.militaryStatus && found.militaryStatus !== AR.hiring.militaryNotRequiredValue
          ? found.militaryStatus
          : ''
      );
      setLastSalary(found.lastSalary !== undefined ? String(found.lastSalary) : '');
      setPersonNotes(found.notes);
      setUpdateExistingContact(false);
    } else {
      setMatchedPerson(null);
      setFullNameAr('');
      setFullNameEn('');
      setPhone('');
      setAddress('');
      setStation(db.settings.stations[0] || '');
      setCustomStation('');
      setPreviousJob('');
      setEducationLevel('');
      setForeignBirthDate('');
      setGender(
        nationalityType === 'egyptian'
          ? deriveGenderFromEgyptianId(nationalIdInput) || ''
          : ''
      );
      setMaritalStatus('');
      setReligion('');
      setMilitaryStatus('');
      setLastSalary('');
      setPersonNotes('');
      setUpdateExistingContact(true);
    }
    setCategory('');
  };

  const handleFilesSelected = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = e.target.files;
    if (!files || files.length === 0) return;

    setAttachmentError(null);
    setIsCompressing(true);

    try {
      const results: PendingAttachment[] = [];
      for (const file of Array.from(files)) {
        const compressed = await compressImageToJpeg(file);
        results.push({
          id: generateId(),
          fileName: compressed.fileName,
          dataUrl: compressed.dataUrl,
          sizeBytes: compressed.sizeBytes,
          width: compressed.width,
          height: compressed.height,
        });
      }
      setPendingAttachments((prev) => [...prev, ...results]);
    } catch (err) {
      setAttachmentError(
        err instanceof Error ? err.message : AR.hiring.errors.imageCompressFallback
      );
    } finally {
      setIsCompressing(false);
      e.target.value = '';
    }
  };

  const handleSaveApplication = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isReadOnly) {
      setErrors({ general: AR.hiring.errors.readOnlyBlocked });
      return;
    }

    const nextErrors: FieldErrors = {};
    const effectiveStation =
      station === '__custom__' ? customStation.trim() : station.trim();

    if (!matchedPerson || updateExistingContact) {
      if (!fullNameAr.trim()) {
        nextErrors.fullNameAr = AR.hiring.errors.fullNameArRequired;
      }
      const phoneErr = validatePhone(phone);
      if (phoneErr) {
        nextErrors.phone = phoneErr;
      }
      if (!address.trim()) {
        nextErrors.address = AR.hiring.errors.addressRequired;
      }
      if (!effectiveStation) {
        nextErrors.station = AR.hiring.errors.stationRequired;
      }
      if (lastSalary.trim()) {
        const parsedLastSalary = Number(lastSalary.trim());
        if (!Number.isFinite(parsedLastSalary) || parsedLastSalary <= 0) {
          nextErrors.lastSalary = AR.workflow.salaryInvalidError;
        }
      }
    }

    if (!registrationDate) {
      nextErrors.registrationDate = AR.hiring.errors.registrationDateRequired;
    }

    let resolvedManualPeriodsCount = 0;
    if (!matchedPerson) {
      const trimmedPeriods = manualPreviousPeriodsInput.trim();
      if (applicationKind === 'return') {
        const parsedPeriods = Number(trimmedPeriods);
        if (
          !trimmedPeriods ||
          !Number.isInteger(parsedPeriods) ||
          parsedPeriods < 1 ||
          parsedPeriods > 20
        ) {
          nextErrors.previousPeriodsCount = AR.hiring.previousPeriodsRequiredError;
        } else {
          resolvedManualPeriodsCount = parsedPeriods;
        }
      } else if (trimmedPeriods) {
        const parsedPeriods = Number(trimmedPeriods);
        if (
          !Number.isInteger(parsedPeriods) ||
          parsedPeriods < 0 ||
          parsedPeriods > 20
        ) {
          nextErrors.previousPeriodsCount = AR.hiring.previousPeriodsRangeError;
        } else {
          resolvedManualPeriodsCount = parsedPeriods;
        }
      }
    }

    if (matchedPerson?.isBannedFromRehire && !rehireExceptionNote.trim()) {
      nextErrors.rehireExceptionNote = pickGendered(
        'rehireExceptionRequired',
        effectiveGender
      );
    }

    if (Object.keys(nextErrors).length > 0) {
      setErrors(nextErrors);
      return;
    }

    setIsSaving(true);
    setErrors({});

    try {
      const now = new Date().toISOString();
      const savedAttachments: AttachmentRecord[] = [];

      for (const att of pendingAttachments) {
        const stored = await storageService.saveAttachment(att.fileName, att.dataUrl);
        savedAttachments.push({
          id: att.id,
          fileName: att.fileName,
          relativePath: stored.relativePath,
          mimeType: 'image/jpeg',
          sizeBytes: stored.sizeBytes,
          addedAt: now,
        });
      }

      let personId: string;
      let personNameForSuccess: string;
      const nextPeople = [...db.people];
      const nextAuditLogs: AuditLogRecord[] = [...db.auditLogs];

      const resolvedGenderForSave: GenderType | undefined =
        nationalityType === 'egyptian'
          ? deriveGenderFromEgyptianId(nationalIdInput)
          : gender || undefined;

      const resolvedMilitaryForSave: MilitaryStatusType = isMilitaryRequired({
        nationalityType,
        nationalId: nationalityType === 'egyptian' ? nationalIdInput : undefined,
        gender: resolvedGenderForSave,
      })
        ? militaryStatus || AR.hiring.militaryNotRequiredValue
        : AR.hiring.militaryNotRequiredValue;

      const parsedLastSalary = lastSalary.trim() ? Number(lastSalary.trim()) : undefined;

      const normalizedMaritalForSave = normalizeMaritalForGender(
        maritalStatus,
        resolvedGenderForSave || matchedPerson?.gender
      );

      if (!matchedPerson) {
        personId = generateId();
        personNameForSuccess = fullNameAr.trim();
        const newPerson: PersonRecord = {
          id: personId,
          nationalityType,
          nationalId: nationalityType === 'egyptian' ? nationalIdInput.trim() : undefined,
          passportNumber:
            nationalityType === 'foreign' ? passportNumberInput.trim() : undefined,
          passportCountry:
            nationalityType === 'foreign' ? passportCountryInput.trim() : undefined,
          birthDate:
            nationalityType === 'foreign' && foreignBirthDate.trim()
              ? foreignBirthDate.trim()
              : undefined,
          gender: resolvedGenderForSave,
          maritalStatus: (normalizedMaritalForSave || undefined) as
            | MaritalStatusType
            | undefined,
          religion: religion || undefined,
          militaryStatus:
            nationalityType === 'egyptian' && resolvedGenderForSave === 'ذكر'
              ? militaryStatus || undefined
              : AR.hiring.militaryNotRequiredValue,
          lastSalary: parsedLastSalary,
          educationLevel: educationLevel.trim() || undefined,
          fullNameAr: fullNameAr.trim(),
          fullNameEn: fullNameEn.trim(),
          phone: phone.trim(),
          address: address.trim(),
          station: effectiveStation,
          previousJob: previousJob.trim(),
          notes: personNotes.trim(),
          isBannedFromRehire: false,
          archived: false,
          createdAt: now,
          updatedAt: now,
        };
        nextPeople.push(newPerson);
      } else {
        personId = matchedPerson.id;
        personNameForSuccess = matchedPerson.fullNameAr;
        if (updateExistingContact) {
          const idx = nextPeople.findIndex((p) => p.id === matchedPerson.id);
          if (idx !== -1) {
            const old = nextPeople[idx];
            if (old.fullNameAr !== fullNameAr.trim()) {
              nextAuditLogs.push({
                id: generateId(),
                entityType: 'person',
                entityId: old.id,
                entityLabel: fullNameAr.trim(),
                fieldName: AR.people.profile.editModal.auditFieldNameAr,
                oldValue: old.fullNameAr,
                newValue: fullNameAr.trim(),
                changedAt: now,
              });
            }
            if (old.fullNameEn !== fullNameEn.trim()) {
              nextAuditLogs.push({
                id: generateId(),
                entityType: 'person',
                entityId: old.id,
                entityLabel: fullNameAr.trim(),
                fieldName: AR.people.profile.editModal.auditFieldNameEn,
                oldValue: old.fullNameEn || AR.common.dash,
                newValue: fullNameEn.trim() || AR.common.dash,
                changedAt: now,
              });
            }
            nextPeople[idx] = {
              ...old,
              fullNameAr: fullNameAr.trim(),
              fullNameEn: fullNameEn.trim(),
              phone: phone.trim(),
              address: address.trim(),
              station: effectiveStation,
              previousJob: previousJob.trim(),
              educationLevel: educationLevel.trim() || undefined,
              gender: resolvedGenderForSave || old.gender,
              maritalStatus: (normalizedMaritalForSave || undefined) as
                | MaritalStatusType
                | undefined,
              religion: religion || undefined,
              militaryStatus:
                nationalityType === 'egyptian' && resolvedGenderForSave === 'ذكر'
                  ? militaryStatus || undefined
                  : resolvedMilitaryForSave,
              lastSalary: parsedLastSalary,
              birthDate:
                nationalityType === 'foreign' && foreignBirthDate.trim()
                  ? foreignBirthDate.trim()
                  : old.birthDate,
              notes: personNotes.trim(),
              updatedAt: now,
            };
            personNameForSuccess = fullNameAr.trim();
          }
        }
      }

      const appId = generateId();
      const appNumber = generateNextApplicationNumber(
        db.applications,
        registrationDate
      );

      const previousPeriodsCountForSave = matchedPerson
        ? inferredKindInfo.previousEndedPeriodsCount
        : resolvedManualPeriodsCount;

      const newApplication: ApplicationRecord = {
        id: appId,
        applicationNumber: appNumber,
        personId,
        registrationDate,
        status: 'جديد',
        kind: applicationKind,
        previousPeriodsCount: previousPeriodsCountForSave,
        category: category || undefined,
        stationAtApplication: effectiveStation || matchedPerson?.station || '',
        previousJobAtApplication: previousJob.trim() || matchedPerson?.previousJob || '',
        educationLevel:
          educationLevel.trim() || matchedPerson?.educationLevel || undefined,
        applicantNotes: applicantNotes.trim(),
        rehireExceptionNote: matchedPerson?.isBannedFromRehire
          ? rehireExceptionNote.trim()
          : undefined,
        documentsChecklist: checklist.map((item) => ({
          ...item,
          note: item.note.trim(),
        })),
        attachments: savedAttachments,
        archived: false,
        createdAt: now,
        updatedAt: now,
      };

      const appLabel = `${personNameForSuccess} (طلب ${appNumber})`;
      nextAuditLogs.push(
        {
          id: generateId(),
          entityType: 'application',
          entityId: appId,
          entityLabel: appLabel,
          fieldName: 'تاريخ التقديم',
          oldValue: AR.common.dash,
          newValue: registrationDate,
          changedAt: now,
        },
        {
          id: generateId(),
          entityType: 'application',
          entityId: appId,
          entityLabel: appLabel,
          fieldName: 'حالة الطلب',
          oldValue: AR.common.dash,
          newValue: 'جديد',
          changedAt: now,
        },
        {
          id: generateId(),
          entityType: 'application',
          entityId: appId,
          entityLabel: appLabel,
          fieldName: AR.hiring.applicationKindLabel,
          oldValue: AR.common.dash,
          newValue:
            applicationKind === 'return'
              ? AR.hiring.kindReturnOption
              : AR.hiring.kindNewOption,
          changedAt: now,
        }
      );

      if (previousPeriodsCountForSave > 0) {
        nextAuditLogs.push({
          id: generateId(),
          entityType: 'application',
          entityId: appId,
          entityLabel: appLabel,
          fieldName: AR.hiring.previousPeriodsCountLabel,
          oldValue: AR.common.dash,
          newValue: String(previousPeriodsCountForSave),
          changedAt: now,
        });
      }

      const nextDb: PrintexDatabase = {
        ...db,
        people: nextPeople,
        applications: [...db.applications, newApplication],
        auditLogs: nextAuditLogs,
      };

      await onCommitDatabase(nextDb);

      setSavedSuccessInfo({
        applicationId: appId,
        applicationNumber: appNumber,
        personId,
        personName: personNameForSuccess,
        personGender: resolvedGenderForSave || matchedPerson?.gender,
      });
      setLookupExecuted(false);
      setMatchedPerson(null);
      setManualPreviousPeriodsInput('');
      setPendingAttachments([]);
    } catch (err) {
      setErrors({
        general: err instanceof Error ? err.message : AR.hiring.errors.saveFallback,
      });
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <div className="space-y-4 max-w-6xl">
      {savedSuccessInfo && (
        <div className="space-y-4">
          <div className="p-4 bg-emerald-50 border border-emerald-300 rounded-md flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-start gap-2.5">
              <CheckCircle2 className="w-5 h-5 text-emerald-700 shrink-0 mt-0.5" />
              <div>
                <div className="text-sm font-bold text-emerald-950">
                  {AR.hiring.savedBannerTitle}
                </div>
                <div className="text-xs text-emerald-900 mt-0.5 flex flex-wrap items-center gap-2">
                  <span>
                    {pickGendered('savedApplicantLabel', savedSuccessInfo.personGender)}{' '}
                    <strong>{savedSuccessInfo.personName}</strong>
                  </span>
                  <span aria-hidden="true">·</span>
                  <span>
                    {AR.hiring.savedAppNumberLabel}{' '}
                    <strong className="font-mono tabular-nums">
                      {savedSuccessInfo.applicationNumber}
                    </strong>
                  </span>
                </div>
              </div>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => onOpenPersonProfile(savedSuccessInfo.personId)}
                className="px-3.5 py-1.5 text-xs font-semibold bg-white border border-emerald-300 text-emerald-900 rounded hover:bg-emerald-100/70 transition-colors whitespace-nowrap"
              >
                {pickGendered('openPersonFileButton', savedSuccessInfo.personGender)}
              </button>
              <button
                type="button"
                onClick={resetWholeForm}
                className="px-3.5 py-1.5 text-xs font-semibold bg-[#14476B] text-white rounded hover:bg-[#0F3856] transition-colors whitespace-nowrap"
              >
                {pickGendered('registerAnotherButton', savedSuccessInfo.personGender)}
              </button>
            </div>
          </div>

          <ApplicationWorkflowPanel
            db={db}
            applicationId={savedSuccessInfo.applicationId}
            isReadOnly={isReadOnly}
            onCommitDatabase={onCommitDatabase}
          />
        </div>
      )}

      {/* Identity Verification Card */}
      {!savedSuccessInfo && (
        <section className="bg-white border border-slate-200 rounded-md p-4">
          <div className="flex flex-wrap items-center justify-between gap-3 mb-3.5">
            <div>
              <h2 className="text-sm font-bold text-slate-900">
                {AR.hiring.identitySectionTitle}
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                {AR.hiring.identitySectionHint}
              </p>
            </div>
            {lookupExecuted && (
              <button
                type="button"
                onClick={resetWholeForm}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded transition-colors"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>{AR.hiring.newSearchButton}</span>
              </button>
            )}
          </div>

          <form onSubmit={handleIdentitySearch} className="space-y-3">
            <div className="inline-flex p-0.5 bg-slate-100 rounded border border-slate-200">
              <button
                type="button"
                onClick={() => {
                  setNationalityType('egyptian');
                  setErrors({});
                  setLookupExecuted(false);
                  setMatchedPerson(null);
                  setManualPreviousPeriodsInput('');
                  setGender('');
                  setMilitaryStatus('');
                }}
                className={`px-3.5 py-1.5 text-xs font-medium rounded transition-colors whitespace-nowrap ${
                  nationalityType === 'egyptian'
                    ? 'bg-white text-[#14476B] shadow-xs font-bold'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {`${pickGendered('nationalityEgyptian', effectiveGender)} (الرقم القومي)`}
              </button>
              <button
                type="button"
                onClick={() => {
                  setNationalityType('foreign');
                  setErrors({});
                  setLookupExecuted(false);
                  setMatchedPerson(null);
                  setManualPreviousPeriodsInput('');
                  setGender('');
                  setMilitaryStatus('');
                }}
                className={`px-3.5 py-1.5 text-xs font-medium rounded transition-colors whitespace-nowrap ${
                  nationalityType === 'foreign'
                    ? 'bg-white text-[#14476B] shadow-xs font-bold'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {pickGendered('nationalityForeign', effectiveGender)}
              </button>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-12 gap-3 items-start">
              {nationalityType === 'egyptian' ? (
                <div className="md:col-span-8">
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    {AR.hiring.nationalIdLabel}{' '}
                    <span className="text-red-600">{AR.common.requiredMark}</span>
                  </label>
                  <input
                    type="text"
                    inputMode="numeric"
                    maxLength={14}
                    value={nationalIdInput}
                    onChange={(e) => {
                      setNationalIdInput(e.target.value);
                      if (errors.nationalId) {
                        setErrors({ ...errors, nationalId: undefined });
                      }
                    }}
                    placeholder={AR.hiring.nationalIdPlaceholder}
                    className={`w-full px-3 py-2 text-sm ltr-field font-mono tabular-nums bg-white border rounded focus:outline-none focus:ring-2 focus:ring-[#14476B]/20 ${
                      errors.nationalId ||
                      (nationalIdInput.trim().length === 14 &&
                        parsedNationalId &&
                        !parsedNationalId.valid)
                        ? 'border-red-500 focus:border-red-500'
                        : 'border-slate-300 focus:border-[#14476B]'
                    }`}
                  />
                  {errors.nationalId ? (
                    <p className="mt-1 text-xs font-medium text-red-700">
                      {errors.nationalId}
                    </p>
                  ) : parsedNationalId && parsedNationalId.valid ? (
                    <div className="mt-1.5 space-y-1.5">
                      <div className="px-2.5 py-1 bg-sky-50 border border-sky-200 rounded text-xs text-[#14476B] flex flex-wrap items-center gap-3">
                        <span className="tabular-nums">
                          {AR.nationalIdInfo.birthDateLabel}{' '}
                          <strong>{parsedNationalId.data.birthDate}</strong>
                        </span>
                        <span aria-hidden="true">·</span>
                        <span>
                          {AR.nationalIdInfo.genderLabel}{' '}
                          <strong>{parsedNationalId.data.gender}</strong>
                        </span>
                        <span aria-hidden="true">·</span>
                        <span>
                          {AR.nationalIdInfo.governorateLabel}{' '}
                          <strong>{parsedNationalId.data.governorateName}</strong>
                        </span>
                      </div>
                      {inferredKindInfo.previousEndedPeriodsCount > 0 && (
                        <div
                          className={`px-2.5 py-1.5 border rounded text-xs font-semibold flex items-center gap-2 ${
                            inferredKindInfo.kind === 'return'
                              ? 'bg-amber-50 border-amber-300 text-amber-950'
                              : 'bg-sky-50 border-sky-300 text-[#14476B]'
                          }`}
                        >
                          <AlertTriangle
                            className={`w-4 h-4 shrink-0 ${
                              inferredKindInfo.kind === 'return'
                                ? 'text-amber-700'
                                : 'text-[#14476B]'
                            }`}
                          />
                          <span>
                            {inferredKindInfo.kind === 'return' ? (
                              <>
                                {AR.hiring.gapReturnBannerPrefix}{' '}
                                <span className="tabular-nums">
                                  {inferredKindInfo.gapMonths ?? 0}
                                </span>{' '}
                                {AR.hiring.gapReturnBannerUnit}
                              </>
                            ) : (
                              <>
                                {AR.hiring.gapNewBannerPrefix}{' '}
                                <span className="tabular-nums">
                                  {inferredKindInfo.thresholdMonths}
                                </span>{' '}
                                {AR.hiring.gapNewBannerSuffix}
                              </>
                            )}
                            {' — '}
                            {AR.hiring.previousPeriodsCountLabel}:{' '}
                            <span className="tabular-nums">
                              {inferredKindInfo.previousEndedPeriodsCount}
                            </span>
                          </span>
                        </div>
                      )}
                    </div>
                  ) : nationalIdInput.trim().length === 14 &&
                    parsedNationalId &&
                    !parsedNationalId.valid ? (
                    <p className="mt-1 text-xs font-medium text-red-700">
                      {parsedNationalId.error}
                    </p>
                  ) : null}
                </div>
              ) : (
                <>
                  <div className="md:col-span-4">
                    <label className="block text-xs font-semibold text-slate-700 mb-1">
                      {AR.hiring.passportNumberLabel}{' '}
                      <span className="text-red-600">{AR.common.requiredMark}</span>
                    </label>
                    <input
                      type="text"
                      value={passportNumberInput}
                      onChange={(e) => {
                        setPassportNumberInput(e.target.value);
                        if (errors.passportNumber) {
                          setErrors({ ...errors, passportNumber: undefined });
                        }
                      }}
                      placeholder={AR.hiring.passportNumberPlaceholder}
                      className={`w-full px-3 py-2 text-sm ltr-field font-mono bg-white border rounded focus:outline-none focus:ring-2 focus:ring-[#14476B]/20 ${
                        errors.passportNumber
                          ? 'border-red-500 focus:border-red-500'
                          : 'border-slate-300 focus:border-[#14476B]'
                      }`}
                    />
                    {errors.passportNumber && (
                      <p className="mt-1 text-xs font-medium text-red-700">
                        {errors.passportNumber}
                      </p>
                    )}
                  </div>

                  <div className="md:col-span-4">
                    <label className="block text-xs font-semibold text-slate-700 mb-1">
                      {AR.hiring.passportCountryLabel}{' '}
                      <span className="text-red-600">{AR.common.requiredMark}</span>
                    </label>
                    <input
                      type="text"
                      list="passport-countries"
                      value={passportCountryInput}
                      onChange={(e) => {
                        setPassportCountryInput(e.target.value);
                        if (errors.passportCountry) {
                          setErrors({ ...errors, passportCountry: undefined });
                        }
                      }}
                      placeholder={AR.hiring.passportCountryPlaceholder}
                      className={`w-full px-3 py-2 text-sm bg-white border rounded focus:outline-none focus:ring-2 focus:ring-[#14476B]/20 ${
                        errors.passportCountry
                          ? 'border-red-500 focus:border-red-500'
                          : 'border-slate-300 focus:border-[#14476B]'
                      }`}
                    />
                    <datalist id="passport-countries">
                      {AR.hiring.suggestedCountries.map((country) => (
                        <option key={country} value={country} />
                      ))}
                    </datalist>
                    {errors.passportCountry && (
                      <p className="mt-1 text-xs font-medium text-red-700">
                        {errors.passportCountry}
                      </p>
                    )}
                  </div>
                </>
              )}

              <div className="md:col-span-4 md:pt-5">
                <button
                  type="submit"
                  className="w-full inline-flex items-center justify-center gap-2 px-4 py-2 text-sm font-semibold text-white bg-[#14476B] hover:bg-[#0F3856] rounded transition-colors whitespace-nowrap"
                >
                  <Search className="w-4 h-4" />
                  <span>{AR.hiring.verifyButton}</span>
                </button>
              </div>
            </div>
          </form>
        </section>
      )}

      {lookupExecuted && !savedSuccessInfo && (
        <form onSubmit={handleSaveApplication} className="space-y-4">
          {matchedPerson ? (
            <div className="space-y-3">
              {/* Returning Worker Amber Banner */}
              <div className="p-3.5 bg-amber-50 border border-amber-300 rounded-md flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-start gap-2.5">
                  <AlertTriangle className="w-5 h-5 text-amber-700 shrink-0 mt-0.5" />
                  <div>
                    <div className="text-sm font-bold text-amber-950">
                      {pickGendered('returningBannerTitlePrefix', effectiveGender)}{' '}
                      <span className="tabular-nums">{matchedPersonPeriods.length}</span>
                      {matchedPersonApplications.length > 0 && (
                        <>
                          {' '}
                          · {AR.hiring.returningBannerAppsPrefix}{' '}
                          <span className="tabular-nums">
                            {matchedPersonApplications.length}
                          </span>
                        </>
                      )}
                    </div>
                    <div className="text-xs text-amber-900 mt-0.5">
                      {inferredKindInfo.previousEndedPeriodsCount > 0 && (
                        <div
                          className={`text-xs font-bold mt-0.5 ${
                            inferredKindInfo.kind === 'return'
                              ? 'text-amber-950'
                              : 'text-[#14476B]'
                          }`}
                        >
                          {inferredKindInfo.kind === 'return' ? (
                            <>
                              {AR.hiring.gapReturnBannerPrefix}{' '}
                              <span className="tabular-nums">
                                {inferredKindInfo.gapMonths ?? 0}
                              </span>{' '}
                              {AR.hiring.gapReturnBannerUnit}
                            </>
                          ) : (
                            <>
                              {AR.hiring.gapNewBannerPrefix}{' '}
                              <span className="tabular-nums">
                                {inferredKindInfo.thresholdMonths}
                              </span>{' '}
                              {AR.hiring.gapNewBannerSuffix}
                            </>
                          )}
                        </div>
                      )}
                      {AR.hiring.returningRegisteredName}{' '}
                      <span className="font-semibold">{matchedPerson.fullNameAr}</span>
                      <span className="mx-1.5" aria-hidden="true">·</span>
                      {AR.hiring.returningIdentityLabel}{' '}
                      <span className="ltr-field tabular-nums font-medium">
                        {formatIdentityDisplay(matchedPerson)}
                      </span>
                      <span className="mx-1.5" aria-hidden="true">·</span>
                      {AR.hiring.returningSeparateNotice}
                    </div>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setShowHistoryModal(true)}
                  className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold text-amber-950 bg-white border border-amber-400 rounded hover:bg-amber-100 transition-colors whitespace-nowrap"
                >
                  <History className="w-4 h-4" />
                  <span>{AR.hiring.viewFullHistoryButton}</span>
                </button>
              </div>

              {/* Banned Red Banner */}
              {matchedPerson.isBannedFromRehire && (
                <div className="p-3.5 bg-red-50 border border-red-300 rounded-md space-y-2.5">
                  <div className="flex items-start gap-2.5">
                    <ShieldAlert className="w-5 h-5 text-red-700 shrink-0 mt-0.5" />
                    <div>
                      <div className="text-sm font-bold text-red-950">
                        {pickGendered('bannedBannerTitle', effectiveGender)}
                      </div>
                      <div className="text-xs text-red-800 mt-0.5">
                        {AR.hiring.bannedReasonPrefix}{' '}
                        {matchedPerson.banReason || AR.hiring.bannedReasonFallback}
                      </div>
                    </div>
                  </div>
                  <div>
                    <label className="block text-xs font-bold text-red-950 mb-1">
                      {AR.hiring.rehireExceptionLabel}{' '}
                      <span className="text-red-700">
                        {AR.hiring.rehireExceptionRequiredTag}
                      </span>
                    </label>
                    <textarea
                      rows={2}
                      value={rehireExceptionNote}
                      onChange={(e) => {
                        setRehireExceptionNote(e.target.value);
                        if (errors.rehireExceptionNote) {
                          setErrors({ ...errors, rehireExceptionNote: undefined });
                        }
                      }}
                      placeholder={AR.hiring.rehireExceptionPlaceholder}
                      className={`w-full px-3 py-1.5 text-sm bg-white border rounded focus:outline-none focus:ring-2 focus:ring-red-500/20 ${
                        errors.rehireExceptionNote
                          ? 'border-red-600'
                          : 'border-red-300 focus:border-red-500'
                      }`}
                    />
                    {errors.rehireExceptionNote && (
                      <p className="mt-1 text-xs font-semibold text-red-800">
                        {errors.rehireExceptionNote}
                      </p>
                    )}
                  </div>
                </div>
              )}
            </div>
          ) : (
            <div className="px-3.5 py-2.5 bg-sky-50 border border-sky-200 rounded-md flex items-center gap-2.5">
              <UserPlus className="w-4 h-4 text-[#14476B] shrink-0" />
              <div className="text-xs text-slate-800">
                <strong className="text-[#14476B]">
                  {pickGendered('applicantNewBanner', effectiveGender)}
                </strong>
                <span className="mx-1.5" aria-hidden="true">·</span>
                <span>{AR.hiring.newApplicantNoticeHint}</span>
              </div>
            </div>
          )}

          {/* Person Details */}
          <section className="bg-white border border-slate-200 rounded-md p-4">
            <div className="flex flex-wrap items-center justify-between gap-3 mb-3.5 pb-2.5 border-b border-slate-200">
              <div className="flex items-center gap-2">
                {matchedPerson ? (
                  <UserCheck className="w-4 h-4 text-[#14476B]" />
                ) : (
                  <UserPlus className="w-4 h-4 text-[#14476B]" />
                )}
                <h3 className="text-sm font-bold text-slate-900">
                  {pickGendered('personSectionTitle', effectiveGender)}
                </h3>
              </div>

              {matchedPerson && (
                <label className="inline-flex items-center gap-2 text-xs font-medium text-slate-700 cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={updateExistingContact}
                    onChange={(e) => setUpdateExistingContact(e.target.checked)}
                    className="w-3.5 h-3.5 rounded border-slate-300 text-[#14476B] focus:ring-[#14476B]"
                  />
                  <span>{pickGendered('updateContactCheckbox', effectiveGender)}</span>
                </label>
              )}
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  {AR.hiring.fullNameArLabel}{' '}
                  <span className="text-red-600">{AR.common.requiredMark}</span>
                </label>
                <input
                  type="text"
                  value={fullNameAr}
                  disabled={Boolean(matchedPerson && !updateExistingContact)}
                  onChange={(e) => {
                    setFullNameAr(e.target.value);
                    if (errors.fullNameAr) setErrors({ ...errors, fullNameAr: undefined });
                  }}
                  placeholder={AR.hiring.fullNameArPlaceholder}
                  className={`w-full px-3 py-1.5 text-sm border rounded focus:outline-none focus:ring-2 focus:ring-[#14476B]/20 disabled:bg-slate-50 disabled:text-slate-600 ${
                    errors.fullNameAr
                      ? 'border-red-500'
                      : 'border-slate-300 focus:border-[#14476B]'
                  }`}
                />
                {errors.fullNameAr && (
                  <p className="mt-1 text-xs font-medium text-red-700">
                    {errors.fullNameAr}
                  </p>
                )}
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  {AR.hiring.fullNameEnLabel}
                </label>
                <input
                  type="text"
                  value={fullNameEn}
                  disabled={Boolean(matchedPerson && !updateExistingContact)}
                  onChange={(e) => setFullNameEn(e.target.value)}
                  placeholder={AR.hiring.fullNameEnPlaceholder}
                  className="w-full px-3 py-1.5 text-sm ltr-field border border-slate-300 rounded focus:outline-none focus:border-[#14476B] focus:ring-2 focus:ring-[#14476B]/20 disabled:bg-slate-50 disabled:text-slate-600"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  {AR.hiring.phoneLabel}{' '}
                  <span className="text-red-600">{AR.common.requiredMark}</span>
                </label>
                <input
                  type="text"
                  inputMode="tel"
                  value={phone}
                  disabled={Boolean(matchedPerson && !updateExistingContact)}
                  onChange={(e) => {
                    setPhone(e.target.value);
                    if (errors.phone) setErrors({ ...errors, phone: undefined });
                  }}
                  placeholder={AR.hiring.phonePlaceholder}
                  className={`w-full px-3 py-1.5 text-sm ltr-field tabular-nums border rounded focus:outline-none focus:ring-2 focus:ring-[#14476B]/20 disabled:bg-slate-50 disabled:text-slate-600 ${
                    errors.phone
                      ? 'border-red-500'
                      : 'border-slate-300 focus:border-[#14476B]'
                  }`}
                />
                {errors.phone && (
                  <p className="mt-1 text-xs font-medium text-red-700">{errors.phone}</p>
                )}
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  {AR.hiring.stationLabel}{' '}
                  <span className="text-red-600">{AR.common.requiredMark}</span>
                </label>
                <select
                  value={station}
                  disabled={Boolean(matchedPerson && !updateExistingContact)}
                  onChange={(e) => {
                    setStation(e.target.value);
                    if (errors.station) setErrors({ ...errors, station: undefined });
                  }}
                  className={`w-full px-3 py-1.5 text-sm bg-white border rounded focus:outline-none focus:ring-2 focus:ring-[#14476B]/20 disabled:bg-slate-50 disabled:text-slate-600 ${
                    errors.station
                      ? 'border-red-500'
                      : 'border-slate-300 focus:border-[#14476B]'
                  }`}
                >
                  <option value="">{AR.hiring.stationSelectDefault}</option>
                  {db.settings.stations.map((st) => (
                    <option key={st} value={st}>
                      {st}
                    </option>
                  ))}
                  <option value="__custom__">{AR.hiring.stationOtherOption}</option>
                </select>
                {station === '__custom__' && (
                  <input
                    type="text"
                    value={customStation}
                    disabled={Boolean(matchedPerson && !updateExistingContact)}
                    onChange={(e) => {
                      setCustomStation(e.target.value);
                      if (errors.station) setErrors({ ...errors, station: undefined });
                    }}
                    placeholder={AR.hiring.stationOtherPlaceholder}
                    className="mt-1.5 w-full px-3 py-1.5 text-sm border border-slate-300 rounded focus:outline-none focus:border-[#14476B]"
                  />
                )}
                {errors.station && (
                  <p className="mt-1 text-xs font-medium text-red-700">
                    {errors.station}
                  </p>
                )}
              </div>

              <div className="md:col-span-2">
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  {AR.hiring.addressLabel}{' '}
                  <span className="text-red-600">{AR.common.requiredMark}</span>
                </label>
                <input
                  type="text"
                  value={address}
                  disabled={Boolean(matchedPerson && !updateExistingContact)}
                  onChange={(e) => {
                    setAddress(e.target.value);
                    if (errors.address) setErrors({ ...errors, address: undefined });
                  }}
                  placeholder={AR.hiring.addressPlaceholder}
                  className={`w-full px-3 py-1.5 text-sm border rounded focus:outline-none focus:ring-2 focus:ring-[#14476B]/20 disabled:bg-slate-50 disabled:text-slate-600 ${
                    errors.address
                      ? 'border-red-500'
                      : 'border-slate-300 focus:border-[#14476B]'
                  }`}
                />
                {errors.address && (
                  <p className="mt-1 text-xs font-medium text-red-700">
                    {errors.address}
                  </p>
                )}
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  {AR.hiring.previousJobLabel}
                </label>
                <input
                  type="text"
                  value={previousJob}
                  disabled={Boolean(matchedPerson && !updateExistingContact)}
                  onChange={(e) => setPreviousJob(e.target.value)}
                  placeholder={AR.hiring.previousJobPlaceholder}
                  className="w-full px-3 py-1.5 text-sm border border-slate-300 rounded focus:outline-none focus:border-[#14476B] focus:ring-2 focus:ring-[#14476B]/20 disabled:bg-slate-50 disabled:text-slate-600"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  {AR.hiring.educationLevelLabel}
                </label>
                <input
                  type="text"
                  value={educationLevel}
                  disabled={Boolean(matchedPerson && !updateExistingContact)}
                  onChange={(e) => setEducationLevel(e.target.value)}
                  placeholder={AR.hiring.educationLevelPlaceholder}
                  className="w-full px-3 py-1.5 text-sm border border-slate-300 rounded focus:outline-none focus:border-[#14476B] focus:ring-2 focus:ring-[#14476B]/20 disabled:bg-slate-50 disabled:text-slate-600"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  {AR.hiring.genderLabel}
                </label>
                {nationalityType === 'egyptian' ? (
                  <div className="px-3 py-1.5 text-sm bg-slate-50 border border-slate-300 rounded text-slate-800 flex items-center justify-between gap-2">
                    <span className="font-semibold">
                      {effectiveGender || AR.common.dash}
                    </span>
                    <span className="text-[11px] text-slate-500">
                      {AR.hiring.genderAutoHint}
                    </span>
                  </div>
                ) : (
                  <select
                    value={gender}
                    disabled={Boolean(matchedPerson && !updateExistingContact)}
                    onChange={(e) => setGender(e.target.value as GenderType | '')}
                    className="w-full px-3 py-1.5 text-sm bg-white border border-slate-300 rounded focus:outline-none focus:border-[#14476B] focus:ring-2 focus:ring-[#14476B]/20 disabled:bg-slate-50 disabled:text-slate-600"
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
                  {AR.hiring.maritalStatusLabel}
                </label>
                <select
                  value={maritalStatus}
                  disabled={Boolean(matchedPerson && !updateExistingContact)}
                  onChange={(e) => setMaritalStatus(e.target.value)}
                  className="w-full px-3 py-1.5 text-sm bg-white border border-slate-300 rounded focus:outline-none focus:border-[#14476B] focus:ring-2 focus:ring-[#14476B]/20 disabled:bg-slate-50 disabled:text-slate-600"
                >
                  <option value="">{AR.hiring.maritalStatusSelectDefault}</option>
                  {maritalOptions.map((m) => (
                    <option key={m} value={m}>
                      {m}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  {AR.hiring.religionLabel}
                </label>
                <select
                  value={religion}
                  disabled={Boolean(matchedPerson && !updateExistingContact)}
                  onChange={(e) => setReligion(e.target.value as ReligionType | '')}
                  className="w-full px-3 py-1.5 text-sm bg-white border border-slate-300 rounded focus:outline-none focus:border-[#14476B] focus:ring-2 focus:ring-[#14476B]/20 disabled:bg-slate-50 disabled:text-slate-600"
                >
                  <option value="">{AR.hiring.religionSelectDefault}</option>
                  {AR.hiring.religionOptions.map((r) => (
                    <option key={r} value={r}>
                      {r}
                    </option>
                  ))}
                </select>
              </div>

              {showMilitaryField && (
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    {AR.hiring.militaryStatusLabel}
                  </label>
                  <select
                    value={militaryStatus}
                    disabled={Boolean(matchedPerson && !updateExistingContact)}
                    onChange={(e) =>
                      setMilitaryStatus(e.target.value as MilitaryStatusType | '')
                    }
                    className="w-full px-3 py-1.5 text-sm bg-white border border-slate-300 rounded focus:outline-none focus:border-[#14476B] focus:ring-2 focus:ring-[#14476B]/20 disabled:bg-slate-50 disabled:text-slate-600"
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
                  {pickGendered('lastSalaryInputLabel', effectiveGender)}
                </label>
                <input
                  type="number"
                  min={1}
                  step="any"
                  value={lastSalary}
                  disabled={Boolean(matchedPerson && !updateExistingContact)}
                  onChange={(e) => {
                    setLastSalary(e.target.value);
                    if (errors.lastSalary) {
                      setErrors({ ...errors, lastSalary: undefined });
                    }
                  }}
                  placeholder={AR.hiring.lastSalaryPlaceholder}
                  className={`w-full px-3 py-1.5 text-sm ltr-field text-right tabular-nums border rounded focus:outline-none focus:ring-2 focus:ring-[#14476B]/20 disabled:bg-slate-50 disabled:text-slate-600 ${
                    errors.lastSalary
                      ? 'border-red-500'
                      : 'border-slate-300 focus:border-[#14476B]'
                  }`}
                />
                {errors.lastSalary && (
                  <p className="mt-1 text-xs font-medium text-red-700">
                    {errors.lastSalary}
                  </p>
                )}
              </div>

              {nationalityType === 'foreign' && (
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    {AR.hiring.foreignBirthDateLabel}
                  </label>
                  <input
                    type="date"
                    value={foreignBirthDate}
                    disabled={Boolean(matchedPerson && !updateExistingContact)}
                    onChange={(e) => setForeignBirthDate(e.target.value)}
                    className="w-full px-3 py-1.5 text-sm tabular-nums border border-slate-300 rounded focus:outline-none focus:border-[#14476B] focus:ring-2 focus:ring-[#14476B]/20 disabled:bg-slate-50 disabled:text-slate-600"
                  />
                </div>
              )}

              <div className={nationalityType === 'foreign' ? 'md:col-span-2' : 'md:col-span-1'}>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  {AR.hiring.personNotesLabel}
                </label>
                <input
                  type="text"
                  value={personNotes}
                  disabled={Boolean(matchedPerson && !updateExistingContact)}
                  onChange={(e) => setPersonNotes(e.target.value)}
                  placeholder={AR.hiring.personNotesPlaceholder}
                  className="w-full px-3 py-1.5 text-sm border border-slate-300 rounded focus:outline-none focus:border-[#14476B] focus:ring-2 focus:ring-[#14476B]/20 disabled:bg-slate-50 disabled:text-slate-600"
                />
              </div>
            </div>
          </section>

          {/* Application Details */}
          <section className="bg-white border border-slate-200 rounded-md p-4">
            <div className="flex flex-wrap items-center justify-between gap-2 mb-3.5 pb-2.5 border-b border-slate-200">
              <h3 className="text-sm font-bold text-slate-900">
                {AR.hiring.applicationSectionTitle}
              </h3>
              <div className="text-xs text-slate-600">
                {AR.hiring.autoAppNumberLabel}{' '}
                <span className="font-mono tabular-nums font-bold px-2 py-0.5 bg-sky-50 text-[#14476B] border border-sky-200 rounded">
                  {nextApplicationNumber}
                </span>
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-3">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  {AR.hiring.applicationKindLabel}{' '}
                  <span className="text-red-600">{AR.common.requiredMark}</span>
                </label>
                <select
                  aria-label={AR.hiring.applicationKindLabel}
                  value={applicationKind}
                  onChange={(e) => {
                    const nextKind = e.target.value as ApplicationKind;
                    setApplicationKind(nextKind);
                    setKindManuallyOverridden(true);
                    if (errors.previousPeriodsCount) {
                      setErrors({ ...errors, previousPeriodsCount: undefined });
                    }
                  }}
                  className="w-full px-3 py-1.5 text-sm bg-white border border-slate-300 rounded focus:outline-none focus:border-[#14476B] focus:ring-2 focus:ring-[#14476B]/20"
                >
                  <option value="new">{AR.hiring.kindNewOption}</option>
                  <option value="return">{AR.hiring.kindReturnOption}</option>
                </select>
                {inferredKindInfo.previousEndedPeriodsCount > 0 && (
                  <p
                    className={`mt-1 text-[11px] font-medium ${
                      inferredKindInfo.kind === 'return'
                        ? 'text-amber-800'
                        : 'text-[#14476B]'
                    }`}
                  >
                    {inferredKindInfo.kind === 'return'
                      ? `${AR.hiring.gapReturnBannerPrefix} ${inferredKindInfo.gapMonths ?? 0} ${AR.hiring.gapReturnBannerUnit} · `
                      : `${AR.hiring.gapNewBannerPrefix} ${inferredKindInfo.thresholdMonths} ${AR.hiring.gapNewBannerSuffix} · `}
                    {AR.hiring.returningKindHintPrefix}
                  </p>
                )}
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  {AR.hiring.previousPeriodsCountLabel}{' '}
                  {!matchedPerson && applicationKind === 'return' && (
                    <span className="text-red-600">{AR.common.requiredMark}</span>
                  )}
                </label>
                {matchedPerson ? (
                  <>
                    <input
                      type="number"
                      aria-label={AR.hiring.previousPeriodsCountLabel}
                      readOnly
                      disabled
                      value={inferredKindInfo.previousEndedPeriodsCount}
                      className="w-full px-3 py-1.5 text-sm ltr-field text-right tabular-nums bg-slate-50 text-slate-700 border border-slate-300 rounded"
                    />
                    <p className="mt-1 text-[11px] text-slate-500">
                      {AR.hiring.previousPeriodsAutoHint}
                    </p>
                  </>
                ) : (
                  <>
                    <input
                      type="number"
                      aria-label={AR.hiring.previousPeriodsCountLabel}
                      min={applicationKind === 'return' ? 1 : 0}
                      max={20}
                      step={1}
                      value={manualPreviousPeriodsInput}
                      onChange={(e) => {
                        setManualPreviousPeriodsInput(e.target.value);
                        if (errors.previousPeriodsCount) {
                          setErrors({ ...errors, previousPeriodsCount: undefined });
                        }
                      }}
                      placeholder={AR.hiring.previousPeriodsManualPlaceholder}
                      className={`w-full px-3 py-1.5 text-sm ltr-field text-right tabular-nums bg-white border rounded focus:outline-none focus:ring-2 focus:ring-[#14476B]/20 ${
                        errors.previousPeriodsCount
                          ? 'border-red-500 focus:border-red-500'
                          : 'border-slate-300 focus:border-[#14476B]'
                      }`}
                    />
                    {errors.previousPeriodsCount && (
                      <p className="mt-1 text-xs font-medium text-red-700">
                        {errors.previousPeriodsCount}
                      </p>
                    )}
                  </>
                )}
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  {AR.hiring.registrationDateLabel}{' '}
                  <span className="text-red-600">{AR.common.requiredMark}</span>
                </label>
                <input
                  type="date"
                  value={registrationDate}
                  onChange={(e) => {
                    setRegistrationDate(e.target.value);
                    if (errors.registrationDate) {
                      setErrors({ ...errors, registrationDate: undefined });
                    }
                  }}
                  className={`w-full px-3 py-1.5 text-sm tabular-nums border rounded focus:outline-none focus:ring-2 focus:ring-[#14476B]/20 ${
                    errors.registrationDate
                      ? 'border-red-500'
                      : 'border-slate-300 focus:border-[#14476B]'
                  }`}
                />
                {errors.registrationDate && (
                  <p className="mt-1 text-xs font-medium text-red-700">
                    {errors.registrationDate}
                  </p>
                )}
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  {AR.hiring.categoryLabel}
                </label>
                <select
                  value={category}
                  onChange={(e) =>
                    setCategory(e.target.value as ApplicationCategory | '')
                  }
                  className="w-full px-3 py-1.5 text-sm bg-white border border-slate-300 rounded focus:outline-none focus:border-[#14476B] focus:ring-2 focus:ring-[#14476B]/20"
                >
                  <option value="">{AR.hiring.categorySelectDefault}</option>
                  {AR.hiring.categoryOptions.map((cat) => (
                    <option key={cat} value={cat}>
                      {cat}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  {AR.hiring.applicantNotesLabel}
                </label>
                <input
                  type="text"
                  value={applicantNotes}
                  onChange={(e) => setApplicantNotes(e.target.value)}
                  placeholder={AR.hiring.applicantNotesPlaceholder}
                  className="w-full px-3 py-1.5 text-sm border border-slate-300 rounded focus:outline-none focus:border-[#14476B] focus:ring-2 focus:ring-[#14476B]/20"
                />
              </div>
            </div>
          </section>

          {/* Documents Checklist & Attachments */}
          <section className="bg-white border border-slate-200 rounded-md p-4 space-y-3.5">
            <div className="pb-2.5 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="text-sm font-bold text-slate-900">
                  {AR.hiring.docsSectionTitle}
                </h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  {AR.hiring.docsCompressionHint}
                </p>
              </div>
              <div className="text-xs font-semibold tabular-nums px-2.5 py-0.5 bg-slate-100 border border-slate-200 rounded text-slate-700">
                {AR.hiring.docsPresentCountLabel}{' '}
                {checklist.filter((c) => c.status === 'موجود').length} /{' '}
                {checklist.length}
              </div>
            </div>

            <div className="overflow-x-auto border border-slate-200 rounded">
              <table className="w-full text-xs text-right">
                <thead className="bg-slate-100 border-b border-slate-200 text-slate-700">
                  <tr>
                    <th className="px-3 py-2 font-semibold w-1/3">
                      {AR.hiring.docsTableColDoc}
                    </th>
                    <th className="px-3 py-2 font-semibold w-40">
                      {AR.hiring.docsTableColStatus}
                    </th>
                    <th className="px-3 py-2 font-semibold">
                      {AR.hiring.docsTableColNote}
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200">
                  {checklist.map((item, idx) => (
                    <tr key={item.key} className="hover:bg-slate-50">
                      <td className="px-3 py-1.5 font-medium text-slate-800">
                        {item.label}
                      </td>
                      <td className="px-3 py-1.5">
                        <div className="inline-flex p-0.5 bg-slate-100 rounded border border-slate-200">
                          <button
                            type="button"
                            onClick={() => {
                              const next = [...checklist];
                              next[idx] = { ...item, status: 'موجود' };
                              setChecklist(next);
                            }}
                            className={`px-2.5 py-1 text-[11px] font-semibold rounded transition-colors ${
                              item.status === 'موجود'
                                ? 'bg-emerald-600 text-white'
                                : 'text-slate-600 hover:text-slate-900'
                            }`}
                          >
                            {AR.hiring.docStatusPresent}
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              const next = [...checklist];
                              next[idx] = { ...item, status: 'ناقص' };
                              setChecklist(next);
                            }}
                            className={`px-2.5 py-1 text-[11px] font-semibold rounded transition-colors ${
                              item.status === 'ناقص'
                                ? 'bg-amber-600 text-white'
                                : 'text-slate-600 hover:text-slate-900'
                            }`}
                          >
                            {AR.hiring.docStatusMissing}
                          </button>
                        </div>
                      </td>
                      <td className="px-3 py-1.5">
                        <input
                          type="text"
                          value={item.note}
                          onChange={(e) => {
                            const next = [...checklist];
                            next[idx] = { ...item, note: e.target.value };
                            setChecklist(next);
                          }}
                          placeholder={AR.hiring.docNotePlaceholder}
                          className="w-full px-2.5 py-1 text-xs border border-slate-200 rounded focus:outline-none focus:border-[#14476B]"
                        />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <div className="space-y-2.5 pt-1">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <label className="inline-flex items-center gap-2 px-3.5 py-1.5 text-xs font-semibold text-[#14476B] bg-slate-50 border border-slate-300 rounded hover:bg-slate-100 cursor-pointer transition-colors">
                  <Upload className="w-3.5 h-3.5" />
                  <span>
                    {isCompressing
                      ? AR.hiring.compressingImagesButton
                      : AR.hiring.attachImagesButton}
                  </span>
                  <input
                    type="file"
                    accept="image/*"
                    multiple
                    disabled={isCompressing || isReadOnly}
                    onChange={handleFilesSelected}
                    className="hidden"
                  />
                </label>
                {pendingAttachments.length > 0 && (
                  <span className="text-xs text-slate-600 tabular-nums">
                    {AR.hiring.attachedCountLabel} {pendingAttachments.length}
                  </span>
                )}
              </div>

              {attachmentError && (
                <p className="text-xs font-medium text-red-700">{attachmentError}</p>
              )}

              {pendingAttachments.length > 0 && (
                <div className="grid grid-cols-2 sm:grid-cols-4 md:grid-cols-5 gap-2.5">
                  {pendingAttachments.map((att) => (
                    <div
                      key={att.id}
                      className="border border-slate-200 rounded overflow-hidden bg-slate-50"
                    >
                      <div className="aspect-[4/3] bg-slate-100 overflow-hidden">
                        <img
                          src={att.dataUrl}
                          alt={att.fileName}
                          className="w-full h-full object-cover"
                        />
                      </div>
                      <div className="p-1.5 flex items-center justify-between gap-1.5 text-[11px]">
                        <div className="min-w-0">
                          <div className="truncate font-medium text-slate-800">
                            {att.fileName}
                          </div>
                          <div className="text-slate-500 tabular-nums">
                            {Math.round(att.sizeBytes / 1024)} {AR.hiring.kbUnit} · {att.width}×{att.height}
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={() =>
                            setPendingAttachments((prev) =>
                              prev.filter((item) => item.id !== att.id)
                            )
                          }
                          className="p-1 text-slate-400 hover:text-red-700 transition-colors shrink-0"
                          title={AR.hiring.removeAttachmentTitle}
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </section>

          {errors.general && (
            <div className="p-3 bg-red-50 border border-red-300 rounded text-xs font-semibold text-red-800">
              {errors.general}
            </div>
          )}

          <PrintActionBar
            db={db}
            application={null}
            isReadOnly={isReadOnly}
            onCommitDatabase={onCommitDatabase}
            compact
          />

          <div className="flex flex-wrap items-center justify-end gap-2.5 pt-1">
            <button
              type="button"
              onClick={resetWholeForm}
              className="px-4 py-2 text-xs font-semibold text-slate-700 bg-white border border-slate-300 rounded hover:bg-slate-50 transition-colors"
            >
              {AR.hiring.clearFormButton}
            </button>
            <button
              type="submit"
              disabled={isSaving || isCompressing || isReadOnly}
              className="px-5 py-2 text-sm font-semibold text-white bg-[#14476B] hover:bg-[#0F3856] disabled:opacity-50 rounded transition-colors whitespace-nowrap"
            >
              {isSaving
                ? AR.hiring.submittingButton
                : `${AR.hiring.submitButtonPrefix} (${nextApplicationNumber})`}
            </button>
          </div>
        </form>
      )}

      {showHistoryModal && matchedPerson && (
        <PersonHistoryModal
          person={matchedPerson}
          applications={matchedPersonApplications}
          periods={matchedPersonPeriods}
          onClose={() => setShowHistoryModal(false)}
        />
      )}
    </div>
  );
};
