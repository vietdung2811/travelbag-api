import { UserDocument } from './user.schema';

export const displayNameOf = (user: UserDocument | null): string => {
  const name = user?.displayName?.trim();
  if (name && name.length > 0) {
    return name;
  }
  return user?.email.split('@')[0] ?? 'Traveler';
};
