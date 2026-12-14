export type ThemeMode =
  | 'jaipur'
  | 'espresso'
  | 'kashmir'
  | 'banaras'
  | 'coorg';

export type TravelLegMode = 'car' | 'bus' | 'train' | 'plane' | 'two-wheeler' | 'walking';

export interface TripStop {
  id: string;
  name: string;
  mode?: TravelLegMode;
  note?: string;
  placeId?: string;
  formattedAddress?: string;
  lat?: number;
  lng?: number;
  arrivalTime?: string;
  departureTime?: string;
}

export interface TripTodoItem {
  id: string;
  tripId: string;
  text: string;
  completed: boolean;
  createdAt: string;
  scope?: 'personal' | 'group';
  ownerId?: string;
  createdByMemberId?: string;
  createdByName?: string;
  createdByColorIndex?: number;
  editedByName?: string;
  editedAt?: string;
  completedByName?: string;
  completedAt?: string;
  assigneeScope?: 'everyone' | 'specific';
  assignedMemberIds?: string[];
  visibility?: 'everyone' | 'assigned_only';
}

export interface TripNotice {
  id: string;
  tripId: string;
  authorId: string;
  body: string;
  createdAt: string;
}

export interface TripCrewMember {
  id: string;
  tripId: string;
  userId?: string;
  name: string;
  colorIndex: number;
  isAdmin?: boolean;
  isAccountMember?: boolean;
  joinedAt?: string;
  leftAt?: string;
  createdAt: string;
}

export interface TripCrewHistoryEvent {
  id: string;
  tripId: string;
  memberId: string;
  name: string;
  colorIndex: number;
  action: 'joined' | 'left' | 'rejoined' | 'removed';
  timestamp: string;
}

export type ExpenseCategory =
  | 'Stay'
  | 'Food'
  | 'Transport'
  | 'Activities'
  | 'Shopping'
  | 'Lend'
  | 'Other';

export type ExpenseScope = 'group' | 'personal';

export type SplitMode = 'equal' | 'exact';

export interface ExpenseShare {
  memberId: string;
  memberName: string;
  amountMinor: number;
  included: boolean;
  excludedReason?: 'Joined after this expense' | 'Left before this expense' | 'Not selected';
  adminOverride?: boolean;
}

export interface ExpenseDeletionRequest {
  requestedBy: string;
  requestedAt: string;
  status: 'pending' | 'declined';
}

export type PayerMode = 'single' | 'multiple';

export interface ExpensePayer {
  memberId: string;
  memberName: string;
  amountMinor: number;
}

export interface ExpenseLendDetails {
  fromMemberId: string;
  fromMemberName: string;
  toMemberId: string;
  toMemberName: string;
  fromAgreed: boolean;
  toAgreed: boolean;
}

export interface TripExpense {
  id: string;
  tripId: string;
  scope: ExpenseScope;
  ownerId: string;
  title: string;
  amountMinor: number;
  currency?: CurrencyCode;
  category: ExpenseCategory;
  occurredAt: string;
  stopName?: string;
  note?: string;
  upfrontFixed?: boolean;
  payerMode?: PayerMode;
  payerMemberId?: string;
  payerName?: string;
  payers?: ExpensePayer[];
  lendDetails?: ExpenseLendDetails;
  splitMode?: SplitMode;
  splitAmongMode?: 'everyone' | 'specific';
  shares?: ExpenseShare[];
  deletionRequest?: ExpenseDeletionRequest;
  createdAt: string;
  updatedAt: string;
}

export type SettlementPaymentStatus = 'awaiting_confirmation' | 'confirmed';

export interface TripSettlementPayment {
  id: string;
  tripId: string;
  fromMemberId: string;
  fromMemberName: string;
  toMemberId: string;
  toMemberName: string;
  amountMinor: number;
  status: SettlementPaymentStatus;
  createdByViewerId: string;
  createdAt: string;
  confirmedByViewerId?: string;
  confirmedAt?: string;
  fromConfirmed?: boolean;
  toConfirmed?: boolean;
}

export type TripStatus = 'active' | 'completed';

export type CurrencyCode = 'INR' | 'USD' | 'EUR' | 'GBP' | 'AED' | 'JPY' | 'SGD';

export type RouteIllustrationTheme =
  | 'palace'
  | 'coast'
  | 'backwaters'
  | 'mountains'
  | 'lighthouse'
  | 'desert'
  | 'monsoon'
  | 'valley'
  | 'generic';

export interface Trip {
  id: string;
  name: string;
  startLocation: string;
  startPlaceId?: string;
  startFormattedAddress?: string;
  startLat?: number;
  startLng?: number;
  endLocation: string;
  endPlaceId?: string;
  endFormattedAddress?: string;
  endLat?: number;
  endLng?: number;
  endMode?: TravelLegMode;
  maxTravellers: number;
  currentTravellers: number;
  status: TripStatus;
  startDate: string;
  endDate: string;
  baseCurrency: CurrencyCode;
  adminUsername: string;
  joinCode?: string;
  isOpen?: boolean;
  theme: RouteIllustrationTheme;
  stops?: TripStop[];
  createdAt: string;
}

export interface CreateTripInput {
  name: string;
  maxTravellers: number;
  startLocation: string;
  startPlaceId?: string;
  startFormattedAddress?: string;
  startLat?: number;
  startLng?: number;
  endLocation: string;
  endPlaceId?: string;
  endFormattedAddress?: string;
  endLat?: number;
  endLng?: number;
  endMode?: TravelLegMode;
  startDate: string;
  endDate: string;
  baseCurrency: CurrencyCode;
}

export interface UpdateTripSummaryInput {
  maxTravellers: number;
  startLocation: string;
  startPlaceId?: string;
  startFormattedAddress?: string;
  startLat?: number;
  startLng?: number;
  endLocation: string;
  endPlaceId?: string;
  endFormattedAddress?: string;
  endLat?: number;
  endLng?: number;
  endMode?: TravelLegMode;
}

export interface JoinPreviewTrip {
  id: string;
  name: string;
  startLocation: string;
  startPlaceId?: string;
  startFormattedAddress?: string;
  startLat?: number;
  startLng?: number;
  endLocation: string;
  endPlaceId?: string;
  endFormattedAddress?: string;
  endLat?: number;
  endLng?: number;
  endMode?: TravelLegMode;
  adminUsername: string;
  currentTravellers: number;
  maxTravellers: number;
  startDate: string;
  endDate: string;
  baseCurrency: CurrencyCode;
}

export type PreviewDatasetMode = 'live' | 'empty' | 'three' | 'many';

export type MemoryShareScope = 'personal' | 'everyone' | 'specific';
export type MemoryMediaKind = 'image' | 'video';

export interface TripMemoryItem {
  id: string;
  tripId: string;
  destinationKey: string;
  destinationName: string;
  mediaKind: MemoryMediaKind;
  mimeType: string;
  dataUrl: string;
  caption?: string;
  fileName: string;
  shareScope: MemoryShareScope;
  targetMemberIds?: string[];
  senderUserId: string;
  senderMemberId?: string;
  senderName: string;
  senderColorIndex: number;
  acceptedUserIds: string[];
  declinedUserIds: string[];
  createdAt: string;
}
