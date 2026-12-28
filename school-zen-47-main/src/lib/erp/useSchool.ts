import { useQuery } from "@tanstack/react-query";
import { fetchSchoolSettings } from "./api";
import { SCHOOL } from "./format";

/** School details from the database, falling back to the built-in defaults while loading. */
export function useSchool() {
  const { data } = useQuery({ queryKey: ["school"], queryFn: fetchSchoolSettings, staleTime: 5 * 60_000 });
  return {
    ...SCHOOL,
    ...(data
      ? {
          name: data.name,
          tagline: data.tagline ?? SCHOOL.tagline,
          address: data.address ?? SCHOOL.address,
          phone: data.phone ?? SCHOOL.phone,
          email: data.email ?? SCHOOL.email,
        }
      : {}),
  };
}
