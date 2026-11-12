export type DoseStatus = 'pending' | 'taken' | 'missed';
export type Medication = { id: number; name: string; dosage: string; quantity: string; time: string; frequency: string; notes: string; reminderEnabled: boolean; notificationId?: string | null; active: boolean };
export type DoseLog = { id: number; medicationId: number; scheduledDate: string; status: DoseStatus; confirmedAt?: string | null };
export type DoseLogWithMedication = DoseLog & { medicationName: string; dosage: string; quantity: string; time: string };
