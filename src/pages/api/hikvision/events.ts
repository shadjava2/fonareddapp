import { withApiAuth } from '@/lib/api-auth';
import { PERMISSIONS as P } from '@/lib/rbac';
import { prisma } from '@/lib/prisma';
import { effectiveAcsEventClassificationInput } from '@/lib/hikvision/acs-event-ingest-fields';
import { attendancePresenceCellLabel } from '@/lib/hikvision/attendance-classification';
import { NextApiRequest, NextApiResponse } from 'next';

interface HikvisionEvent {
  device_ip: string;
  event_index: number;
  event_time: string;
  event_type: string;
  door_no?: number;
  direction?: string;
  card_no?: string;
  employee_no?: string;
  raw: any;
}

async function handler(
  req: NextApiRequest,
  res: NextApiResponse
) {
  if (req.method === 'GET') {
    try {
      const { page = 1, limit = 50, device_ip, employee_no, startTime, endTime } = req.query;

      const whereClause: any = {};

      if (device_ip) {
        whereClause.device_ip = device_ip;
      }

      if (employee_no) {
        const emp = String(employee_no).trim();
        whereClause.employee_no = { contains: emp };
      }

      if (startTime || endTime) {
        whereClause.event_time = {};
        if (startTime) {
          whereClause.event_time.gte = new Date(startTime as string);
        }
        if (endTime) {
          whereClause.event_time.lte = new Date(endTime as string);
        }
      }

      const skip = (Number(page) - 1) * Number(limit);

      const [events, total] = await Promise.all([
        prisma.acs_events.findMany({
          where: whereClause,
          orderBy: {
            event_time: 'desc',
          },
          skip,
          take: Number(limit),
        }),
        prisma.acs_events.count({
          where: whereClause,
        }),
      ]);

      // Ne résoudre les noms ACS que s’il manque person_name sur l’événement
      const needNameLookup = [
        ...new Set(
          events
            .filter((e) => !String(e.person_name || '').trim())
            .map((e) => String(e.employee_no || '').trim())
            .filter(Boolean)
        ),
      ];
      const users =
        needNameLookup.length > 0
          ? await prisma.acs_users.findMany({
              where: { employee_no: { in: needNameLookup } },
              select: { employee_no: true, name: true },
            })
          : [];
      const nameByEmployee = new Map(
        users.map((u) => [String(u.employee_no).trim(), u.name?.trim() || ''])
      );

      const formattedEvents = events.map((event) => {
        const eff = effectiveAcsEventClassificationInput({
          direction: event.direction,
          event_type: event.event_type,
          raw: event.raw,
        });
        const empNo = String(event.employee_no || '').trim();
        return {
          id: event.id.toString(),
          device_ip: event.device_ip,
          event_index: event.event_index.toString(),
          event_time: event.event_time.toISOString(),
          event_type: event.event_type,
          event_type_effective: eff.event_type,
          door_no: event.door_no,
          direction: event.direction,
          direction_effective: eff.direction,
          presence_label: attendancePresenceCellLabel(
            eff.direction,
            eff.event_type
          ),
          card_no: event.card_no,
          employee_no: event.employee_no,
          employee_name:
            event.person_name?.trim() ||
            nameByEmployee.get(empNo) ||
            undefined,
          source: event.source,
          data_source: event.data_source,
          custom_status: event.custom_status,
          raw: event.raw,
        };
      });

      return res.status(200).json({
        success: true,
        events: formattedEvents,
        pagination: {
          page: Number(page),
          limit: Number(limit),
          total,
          totalPages: Math.ceil(total / Number(limit)),
        },
        message: `${total} événements trouvés`,
      });
    } catch (error: any) {
      console.error('❌ Erreur lors de la récupération des événements:', error);
      return res.status(500).json({
        success: false,
        message: 'Erreur lors de la récupération des événements',
        error: error.message,
      });
    }
  }

  if (req.method === 'POST') {
    try {
      console.log("🔍 Réception d'un nouvel événement Hikvision...");

      const eventData: HikvisionEvent = req.body;

      console.log('🔍 Données reçues:', eventData);

      // Validation des données requises
      if (
        !eventData.device_ip ||
        !eventData.event_index ||
        !eventData.event_time ||
        !eventData.event_type
      ) {
        return res.status(400).json({
          success: false,
          message:
            'Données manquantes: device_ip, event_index, event_time, event_type sont requis',
        });
      }

      // Vérifier si l'événement existe déjà
      const existingEvent = await prisma.acs_events.findFirst({
        where: {
          device_ip: eventData.device_ip,
          event_index: eventData.event_index,
        },
      });

      if (existingEvent) {
        console.log('🔍 Événement déjà existant, ignoré');
        return res.status(200).json({
          success: true,
          message: 'Événement déjà enregistré',
          event: existingEvent,
        });
      }

      // Créer le nouvel événement
      const newEvent = await prisma.acs_events.create({
        data: {
          device_ip: eventData.device_ip,
          event_index: BigInt(eventData.event_index),
          event_time: new Date(eventData.event_time),
          event_type: eventData.event_type,
          door_no: eventData.door_no,
          direction: eventData.direction,
          card_no: eventData.card_no,
          employee_no: eventData.employee_no,
          raw: eventData.raw,
        },
      });

      console.log('✅ Événement créé avec succès:', newEvent.id);

      return res.status(201).json({
        success: true,
        message: 'Événement enregistré avec succès',
        event: {
          id: newEvent.id.toString(),
          device_ip: newEvent.device_ip,
          event_index: newEvent.event_index.toString(),
          event_time: newEvent.event_time.toISOString(),
          event_type: newEvent.event_type,
          door_no: newEvent.door_no,
          direction: newEvent.direction,
          card_no: newEvent.card_no,
          employee_no: newEvent.employee_no,
        },
      });
    } catch (error: any) {
      console.error(
        "❌ Erreur lors de l'enregistrement de l'événement:",
        error
      );
      return res.status(500).json({
        success: false,
        message: "Erreur lors de l'enregistrement de l'événement",
        error: error.message,
      });
    }
  }

  return res.status(405).json({
    success: false,
    message: 'Méthode non autorisée',
  });
}

export default withApiAuth(handler, { anyOf: [P.MODULE_PERSONNEL, P.PRESENCE_VIEW, P.PRESENCE_MANAGE, P.MODULE_ADMIN], writeAnyOf: [P.MODULE_PERSONNEL, P.PRESENCE_MANAGE, P.MODULE_ADMIN] });
