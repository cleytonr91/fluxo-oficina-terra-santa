"use client";

import { useRef, useState } from "react";
import type { VehicleFlow } from "@/types/domain";
import { useAuth } from "@/context/auth-context";
import { canAccessPath } from "@/lib/access-control";
import styles from "./manual-os-button.module.css";

type Props = { vehicle: VehicleFlow; noShow: boolean };
const driveEnabled = process.env.NEXT_PUBLIC_CHECKLIST_DRIVE_ENABLED === "true";

export function ManualOsButton({ vehicle, noShow }: Props) {
  const { profile, user } = useAuth();
  const busy = useRef(false);
  const dialog = useRef<HTMLDialogElement>(null);
  const [open, setOpen] = useState<"os" | "checklist" | null>(null);
  const checklist = open === "checklist";
  const title = checklist ? "Checklist de recebimento" : "O.S. manual";
  if (process.env.NEXT_PUBLIC_FLOW_CONTINGENCY !== "true" || !vehicle.id || noShow ||
      !canAccessPath(profile?.role, "/fluxo", profile?.allowedPaths)) return null;

  function close() {
    if (busy.current) return;
    if (checklist && dialog.current?.dataset.saved === "yes") { dialog.current.close(); return; }
    if (window.confirm(`Fechar ${title}? Imprima ou salve o PDF antes de fechar, para não perder os dados preenchidos.`)) {
      dialog.current?.close();
    }
  }

  async function requestChecklist(body?: FormData) {
    if (!user) throw Error("Faça login novamente.");
    const response = await fetch("/api/checklist?chip=" + encodeURIComponent(vehicle.id), {
      method: body ? "POST" : "GET", body, cache: "no-store",
      headers: { Authorization: "Bearer " + await user.getIdToken() },
      signal: AbortSignal.timeout(65000),
    });
    if (!response.ok) throw Error((await response.json()).error);
    return response;
  }
  async function viewChecklist() {
    if (busy.current) return;
    busy.current = true;
    try {
      const pdf = await (await requestChecklist()).blob();
      if (pdf.type !== "application/pdf") throw Error("PDF indisponível.");
      const link = document.createElement("a");
      link.href = URL.createObjectURL(pdf);
      link.download = "Checklist.pdf";
      link.click();
      setTimeout(() => URL.revokeObjectURL(link.href), 60000);
    } catch (error) { window.alert(error instanceof Error ? error.message : "Consulta indisponível."); }
    finally { busy.current = false; }
  }
  return <>
    {driveEnabled && <button type="button" className={styles.shortcut} onDoubleClick={event => event.stopPropagation()} onClick={event => {
      event.stopPropagation(); void viewChecklist();
    }}>Consultar PDF</button>}
    {vehicle.status === "ativo" && <>
    {(["os", "checklist"] as const).map(kind => <button key={kind} data-form={kind} type="button" className={styles.shortcut} onDoubleClick={event => event.stopPropagation()} onClick={event => {
      event.stopPropagation();
      if (!dialog.current?.open) {
        if (dialog.current) dialog.current.dataset.saved = "no";
        dialog.current?.showModal();
        setOpen(kind);
      }
    }}>{kind === "os" ? "O.S. manual" : "Checklist"}</button>)}
    <dialog ref={dialog} className={styles.dialog} aria-label={title}
      onDoubleClick={event => event.stopPropagation()}
      onCancel={event => { event.preventDefault(); close(); }} onClose={() => setOpen(null)}>
      <button type="button" className={styles.close} onClick={close}>{checklist ? "Fechar checklist" : "Fechar O.S."}</button>
      {open && <iframe src={checklist ? "/Checklist_Recebimento.html" : "/OS_Contingencia_Aracaju.html"} referrerPolicy="no-referrer" title={title}
        className={styles.frame} onLoad={event => {
          const frame = event.currentTarget.contentWindow;
          if (checklist && frame && driveEnabled) {
            const channel = new MessageChannel();
            channel.port1.onmessage = async ({ data }) => {
              if (busy.current || !dialog.current?.open || data?.type !== "save") return;
              busy.current = true;
              try {
                const body = new FormData();
                body.set("batch", data.batch);
                body.set("notes", data.notes);
                body.set("checks", data.checks);
                for (const image of data.photos) body.append(String(image.index), image.blob, "foto.jpg");
                const result = await (await requestChecklist(body)).json();
                if (!result.saved) throw Error("Envio não confirmado.");
                if (dialog.current) dialog.current.dataset.saved = "yes";
                channel.port1.postMessage({ saved: true });
              } catch (error) {
                channel.port1.postMessage({ error: error instanceof Error ? error.message : "Falha no envio." });
              } finally { busy.current = false; }
            };
            frame.postMessage({type:"checklist-channel"}, window.location.origin, [channel.port2]);
          }
          event.currentTarget.contentWindow?.postMessage({
            type: checklist ? "fluxo-checklist" : "fluxo-os-contingencia",
            fields: {
              client: vehicle.clientName, phone: checklist ? undefined : vehicle.phone, vehicle: vehicle.model,
              plate: vehicle.plate, vin: vehicle.chassi, consultor: vehicle.consultantName,
            },
          }, window.location.origin);
        }} />}
    </dialog>
    </>}
  </>;
}
