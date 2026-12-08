import { TIRUNELVELI_AREAS, TIRUNELVELI_DISTRICT, TIRUNELVELI_STATE } from './tirunelveli';

export const indiaData: Record<string, Record<string, Record<string, string[]>>> = {
  [TIRUNELVELI_DISTRICT]: {
    [TIRUNELVELI_STATE]: {
      [TIRUNELVELI_DISTRICT]: TIRUNELVELI_AREAS,
    },
  },
};

export const getCountries = () => [TIRUNELVELI_DISTRICT];
export const getStates = () => [TIRUNELVELI_STATE];
export const getDistricts = () => [TIRUNELVELI_DISTRICT];
export const getCities = () => TIRUNELVELI_AREAS;
