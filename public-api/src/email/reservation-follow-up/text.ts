import type { ReservationFollowUpData } from "./types"
import { COMPANY } from "../reservation-rejection/constants"

export const buildReservationFollowUpText = (data: ReservationFollowUpData): string => {
  return `Paleto.rs
Za pitanja: ${COMPANY.email}

================================================================================
UPLATA JOŠ NIJE EVIDENTIRANA
================================================================================

Zdravo! 🌷

Prošlo je 48 sati od kreiranja Vaše rezervacije, a uplata još uvek nije evidentirana.

Radionica: ${data.eventTitle}
Termin: ${data.eventDateTime}
Broj mesta: ${data.seats}
Broj rezervacije: ${data.orderId}

Ukoliko ste uplatu već izvršili, možete nam poslati potvrdu o uplati na ${COMPANY.email} ili putem poruke na ${COMPANY.phone}, kako bismo mogli da evidentiramo Vašu rezervaciju.

Ako Vam je potrebno još malo vremena za uplatu, slobodno nam se javite putem jednog od navedenih kontakata - potrudićemo se da pronađemo odgovarajuće rešenje.

Ukoliko ste u međuvremenu promenili planove i želite da otkažete rezervaciju, biće nam dovoljno da izaberete tu opciju kako bismo termin mogli da ponudimo drugim zainteresovanima.

Molimo Vas da izaberete jednu od ponuđenih opcija:

Potrebno mi je još 24 sata:
${data.extendUrl}

Odustajem od rezervacije:
${data.cancelUrl}

Hvala Vam na interesovanju i nadamo se da se uskoro vidimo! 💌

Paleto 🎨
`
}
