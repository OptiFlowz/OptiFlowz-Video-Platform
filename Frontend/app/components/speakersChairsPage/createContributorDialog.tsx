import { type ReactNode, useRef } from "react";
import { useQueryClient } from "@tanstack/react-query";
import CreatePersonPopup, { type CreatePersonPayload } from "./createPersonPopup";
import { createPerson, updatePerson, uploadPersonImage, type PeopleApiPerson } from "./peopleApi";

type Props = {
  children?: ReactNode;
  open: boolean;
  token?: string | null;
  onClose: () => void;
  onCreated?: (person: PeopleApiPerson) => void;
};

export function CreateContributorDialog({ open, token, onClose, onCreated, children }: Props) {
  const client = useQueryClient();
  // Keep the created record if the separate image upload needs to be retried.
  const pending = useRef<PeopleApiPerson | null>(null);
  const close = () => {
    pending.current = null;
    onClose();
  };
  const submit = async (payload: CreatePersonPayload) => {
    if (!token) throw new Error("Missing authentication token.");
    const name = `${payload.first_name} ${payload.last_name}`.trim();
    const description = payload.biography.trim();
    let person = pending.current;
    if (!person) {
      person = await createPerson(token, payload);
    } else if (person.name !== name || (person.description ?? "") !== description) {
      person = await updatePerson(token, person.id, { name, description });
    }
    pending.current = person;
    try {
      if (payload.image_file) person = await uploadPersonImage(token, person.id, payload.image_file);
    } finally {
      void client.invalidateQueries({ queryKey: ["people", token] });
      void client.invalidateQueries({ queryKey: ["contributors-search", token] });
    }
    onCreated?.(person);
    close();
  };
  return <CreatePersonPopup open={open} onClose={close} onSubmit={submit}>{children}</CreatePersonPopup>;
}
