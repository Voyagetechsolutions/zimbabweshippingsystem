import { createContext, useContext } from 'react';

export const AdminRegionContext = createContext<'UK' | 'Ireland' | null>(null);

export function useAdminRegion() {
  return useContext(AdminRegionContext);
}
