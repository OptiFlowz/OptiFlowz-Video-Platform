import { fetchFn } from "~/API";
import type { CreatePersonPayload } from "./createPersonPopup";

export type PeopleApiPerson = {
  id: string;
  name: string;
  image_url: string | null;
  description: string | null;
  total_video_count: number | string | null;
};

type PersonMutationResponse = {
  success: boolean;
  person: PeopleApiPerson;
};

export async function createPerson(
  token: string,
  payload: CreatePersonPayload
): Promise<PeopleApiPerson> {
  const headers = new Headers();
  headers.set("Authorization", `Bearer ${token}`);
  headers.set("Content-Type", "application/json");

  const response = await fetchFn<PersonMutationResponse>({
    route: "api/people/create",
    options: {
      method: "POST",
      headers,
      body: JSON.stringify({
        name: `${payload.first_name} ${payload.last_name}`.trim(),
        description: payload.biography.trim(),
      }),
    },
  });

  return response.person;
}

export async function updatePerson(
  token: string,
  personId: string,
  updates: { name?: string; description?: string }
): Promise<PeopleApiPerson> {
  const headers = new Headers();
  headers.set("Authorization", `Bearer ${token}`);
  headers.set("Content-Type", "application/json");

  const response = await fetchFn<PersonMutationResponse>({
    route: `api/people/${personId}`,
    options: {
      method: "PATCH",
      headers,
      body: JSON.stringify(updates),
    },
  });

  return response.person;
}

export async function uploadPersonImage(
  token: string,
  personId: string,
  imageFile: File
): Promise<PeopleApiPerson> {
  const headers = new Headers();
  headers.set("Authorization", `Bearer ${token}`);

  const formData = new FormData();
  formData.append("file", imageFile);

  const response = await fetchFn<PersonMutationResponse>({
    route: `api/people/${personId}/image`,
    options: {
      method: "PATCH",
      headers,
      body: formData,
    },
  });

  return response.person;
}
