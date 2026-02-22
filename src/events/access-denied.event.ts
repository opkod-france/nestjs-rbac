export type AccessDeniedReason =
  | 'missing_permissions'
  | 'missing_roles'
  | 'no_user';

export class AccessDeniedEvent {
  constructor(
    public readonly userId: string | undefined,
    public readonly reason: AccessDeniedReason,
    public readonly required: string[],
    public readonly handler: string,
  ) {}
}
