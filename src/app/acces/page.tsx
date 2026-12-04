import { redirect } from "next/navigation";

/** Ancienne page du mot de passe commun : remplacée par les comptes. */
export default function AccessPage() {
  redirect("/connexion");
}
