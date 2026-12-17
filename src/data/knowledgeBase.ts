import type {
  HelpContentItem,
  HelpModuleId,
  SectionContextHelp,
} from '../types/assistant';
import type { AppSection, EducationLevel, UserPermissions, UserRole } from '../types/school';

export const HELP_MODULE_LABELS: Record<HelpModuleId, string> = {
  general: 'General y acceso',
  dashboard: 'Panel principal',
  enrollments: 'Inscripciones',
  students: 'Alumnos e historial',
  pdf: 'Fichas PDF',
  comparison: 'Comparativa anual',
  export: 'Exportar a Excel',
  settings: 'Ciclos y oferta',
  institutions: 'Instituciones',
  users: 'Usuarios y roles',
  audit: 'Auditoría',
  help: 'Centro de ayuda',
};

export const HELP_CONTENT_TYPE_LABELS: Record<HelpContentItem['contentType'], string> = {
  tutorial: 'Tutorial paso a paso',
  guia_rapida: 'Guía rápida',
  faq: 'Pregunta frecuente',
  articulo: 'Artículo / Instructivo',
  manual: 'Manual administrativo',
  solucion_problemas: 'Solución de problemas',
};

/**
 * Contextual help metadata for every screen of the platform.
 * Synchronized strictly with real controls and modules.
 */
export const SECTION_CONTEXT_HELP: Record<AppSection, SectionContextHelp> = {
  dashboard: {
    section: 'dashboard',
    moduleTitle: 'Panel principal',
    purpose:
      'Ofrece una visión ejecutiva del ciclo lectivo seleccionado para la institución activa: matrícula total, alumnos únicos, distribución por curso/sala/grado y accesos rápidos a las tareas cotidianas.',
    dataToComplete: [
      'No requiere carga directa de formularios; se alimenta automáticamente de las inscripciones y ciclos configurados.',
      'Solo debés seleccionar el ciclo lectivo activo en la barra superior o desde los accesos de años disponibles.',
    ],
    fieldMeanings: [
      { field: 'Selector de ciclo lectivo', meaning: 'Cambia el año calendario visualizado en las métricas y en las pantallas de operación.' },
      { field: 'Selector de institución', meaning: 'Disponible para el Administrador General cuando hay más de un establecimiento registrado.' },
      { field: 'Indicadores de matrícula', meaning: 'Muestran inscripciones activas del ciclo, legajos históricos, documentación completa y cupos ocupados.' },
    ],
    availableActions: [
      'Cambiar el año calendario o la institución activa (según rol).',
      'Iniciar una nueva inscripción desde el botón superior.',
      'Ingresar directamente a Inscripciones, Alumnos, Fichas PDF, Comparativa o Configuración.',
    ],
    requiredPermissions: 'Disponible para todos los usuarios activos autorizados en la institución.',
    typicalSteps: [
      'Verificá en la barra superior que estén seleccionados la institución y el ciclo lectivo correctos.',
      'Revisá el resumen de matrícula y cursos con mayor ocupación.',
      'Usá el menú lateral o el botón «Nueva inscripción» para comenzar a operar.',
    ],
    suggestedQuestions: [
      '¿Cómo cambio el ciclo lectivo que estoy consultando?',
      '¿Dónde registro una nueva inscripción?',
      '¿Qué significan los indicadores del panel principal?',
    ],
    tourId: 'tour_dashboard',
  },
  enrollments: {
    section: 'enrollments',
    moduleTitle: 'Inscripciones',
    purpose:
      'Permite consultar, filtrar, registrar, editar y dar de baja las inscripciones del ciclo lectivo seleccionado, además de generar fichas PDF individuales o en lote y exportar el listado filtrado a Excel.',
    dataToComplete: [
      'Datos personales del alumno (DNI, apellido, nombre, nacimiento, domicilio, localidad, obra social).',
      'Ubicación académica (año, curso/sala/grado, división, turno, tipo y estado de inscripción).',
      'Checklist de documentación presentada (DNI, partida de nacimiento, certificado escolar, ficha médica, CUIL, foto).',
      'Datos familiares (tutor responsable, madre y padre con escolaridad, situación laboral, planes sociales y AUH según plantilla del nivel).',
    ],
    fieldMeanings: [
      { field: 'Tipo de inscripción', meaning: 'Distingue Ingresante, Reinscripción, Pase o Repitente.' },
      { field: 'Estado', meaning: 'Puede ser Confirmada, Pendiente, Baja o Egresado.' },
      { field: 'Trazabilidad', meaning: 'Registra automáticamente número de inscripción, usuario que la creó, última modificación y fecha.' },
      { field: 'Semáforo de documentación', meaning: 'Indica cuántos requisitos obligatorios fueron presentados y cuáles siguen pendientes.' },
    ],
    availableActions: [
      'Registrar un nuevo alumno o reinscribir uno existente («Nueva inscripción»).',
      'Buscar por apellido, nombre, DNI o legajo y filtrar por curso, división, orientación o estado.',
      'Editar datos, cambiar curso/división o realizar pase institucional (Administrador General).',
      'Generar ficha PDF individual, generar paquete ZIP de fichas o exportar el listado a Excel.',
    ],
    requiredPermissions:
      'Todos los roles consultan el listado. Crear requiere permiso de creación; modificar requiere permiso de edición; eliminar requiere permiso de baja; PDF y Excel dependen de sus respectivos permisos.',
    typicalSteps: [
      'Elegí el año calendario en la barra superior.',
      'Pulsá «Nueva inscripción» para cargar un alumno nuevo o buscar uno existente para reinscribir.',
      'Completá datos personales, curso/división, documentación y datos familiares.',
      'Guardá y, si necesitás el comprobante impreso, generá la ficha PDF.',
    ],
    suggestedQuestions: [
      '¿Cómo registro un alumno nuevo en este ciclo lectivo?',
      '¿Cómo busco y filtro alumnos por curso y división?',
      '¿Cómo marco la documentación pendiente o presentada?',
    ],
    tourId: 'tour_enrollments',
  },
  students: {
    section: 'students',
    moduleTitle: 'Alumnos e historial',
    purpose:
      'Centraliza el legajo permanente de cada alumno con su código identificador único, permitiendo consultar su trayectoria multianual sin sobrescribir años anteriores y lanzar reinscripciones.',
    dataToComplete: [
      'Al editar un legajo vigente podés actualizar domicilio, teléfonos, correo, tutores, datos de madre/padre y notas médicas.',
      'Los datos históricos de años anteriores quedan preservados en cada inscripción pasada.',
    ],
    fieldMeanings: [
      { field: 'Legajo permanente', meaning: 'Código interno único que acompaña al alumno durante todos los años en la institución.' },
      { field: 'Historial multianual', meaning: 'Cronología de todos los ciclos lectivos en los que estuvo inscripto, con curso, estado y responsable.' },
      { field: 'Botón Reinscribir', meaning: 'Abre el formulario precargado con los datos del alumno para inscribirlo en un nuevo año calendario.' },
    ],
    availableActions: [
      'Buscar alumnos por apellido, nombre, DNI o legajo permanente.',
      'Ver la ficha integral y el historial año por año.',
      'Actualizar los datos vigentes del alumno (con permiso de edición).',
      'Reinscribir al alumno en otro ciclo lectivo y generar su ficha PDF o Excel de historial.',
    ],
    requiredPermissions:
      'Consulta disponible para todos los roles activos. Edición de legajo y reinscripción requieren los permisos correspondientes.',
    typicalSteps: [
      'Buscá al alumno en el listado de la izquierda.',
      'Seleccioná su registro para ver sus datos vigentes y el historial de años.',
      'Usá «Reinscribir» para un nuevo ciclo o «Generar ficha PDF» en el año deseado.',
    ],
    suggestedQuestions: [
      '¿Cómo consulto el historial completo de un alumno?',
      '¿Cómo realizo una reinscripción reutilizando los datos del alumno?',
      '¿Si actualizo el domicilio, se modifican los registros de años anteriores?',
    ],
    tourId: 'tour_students',
  },
  pdf: {
    section: 'pdf',
    moduleTitle: 'Fichas PDF',
    purpose:
      'Permite generar y descargar fichas de inscripción institucionales en formato A4 de dos páginas (individuales o agrupadas en archivo ZIP) respetando el escudo, nivel educativo y plantilla configurada.',
    dataToComplete: [
      'Seleccioná el ciclo lectivo y, opcionalmente, filtrá por curso, división o alumnos específicos.',
      'No necesitás volver a escribir datos: la ficha se completa automáticamente desde la base de datos.',
    ],
    fieldMeanings: [
      { field: 'Vista previa A4', meaning: 'Muestra las dos páginas oficiales listas para imprimir o descargar en PDF.' },
      { field: 'Paquete ZIP', meaning: 'Descarga múltiples fichas individuales ordenadas dentro de un archivo comprimido .zip.' },
      { field: 'Privacidad en nombres de archivo', meaning: 'Los archivos PDF y ZIP omiten DNI y CUIL en su nombre por resguardo de datos personales.' },
    ],
    availableActions: [
      'Filtrar por ciclo lectivo, curso y división.',
      'Abrir la vista previa individual y descargar o imprimir en A4.',
      'Seleccionar varios o todos los alumnos filtrados y descargar un archivo ZIP.',
    ],
    requiredPermissions: 'Requiere el permiso «Generar fichas PDF» (o rol Administrador General).',
    typicalSteps: [
      'Elegí el ciclo lectivo y aplicá filtros por curso o división si lo deseás.',
      'Para una ficha individual, pulsá «Ver / PDF» en el alumno.',
      'Para descargas masivas, marcá los alumnos o usá la descarga por filtro para generar el archivo ZIP.',
    ],
    suggestedQuestions: [
      '¿Cómo descargo una ficha PDF individual para imprimir en A4?',
      '¿Cómo genero un archivo ZIP con todas las fichas de una división?',
      '¿Por qué aparecen casilleros vacíos en la ficha PDF?',
    ],
    tourId: 'tour_pdf',
  },
  comparison: {
    section: 'comparison',
    moduleTitle: 'Comparativa anual',
    purpose:
      'Compara la evolución de la matrícula, distribución por cursos/divisiones y documentación entre distintos ciclos lectivos mediante gráficos y tablas comparativas.',
    dataToComplete: [
      'Seleccioná los años calendario que querés comparar (podés activar o desactivar años específicos).',
    ],
    fieldMeanings: [
      { field: 'Gráficos evolutivos', meaning: 'Comparan matrícula confirmada, pendiente, ingresantes y reinscriptos por ciclo.' },
      { field: 'Tabla interanual', meaning: 'Resume variación absoluta y porcentual de alumnos entre los años elegidos.' },
    ],
    availableActions: [
      'Seleccionar múltiples ciclos lectivos para comparar.',
      'Visualizar indicadores y gráficos adaptados al nivel educativo de la institución.',
      'Exportar el reporte comparativo a Excel (si contás con permiso de exportación).',
    ],
    requiredPermissions: 'Consulta disponible para todos los roles; la exportación requiere permiso de Excel.',
    typicalSteps: [
      'Activá los años calendario que deseás comparar en la parte superior.',
      'Analizá los gráficos de evolución y el desglose por curso o división.',
      'Si necesitás compartir el informe, pulsá «Exportar comparativa a Excel».',
    ],
    suggestedQuestions: [
      '¿Cómo comparo la matrícula entre 2027 y 2028?',
      '¿Puedo exportar la comparativa anual a Excel?',
    ],
    tourId: 'tour_comparison',
  },
  export: {
    section: 'export',
    moduleTitle: 'Exportar a Excel',
    purpose:
      'Genera planillas Excel (.xlsx) con datos institucionales, matrícula, documentación y hoja de trazabilidad administrativa, eligiendo distintos alcances multianuales.',
    dataToComplete: [
      'Elegí el alcance de exportación: todos los años, un año específico, varios años, un curso, una división o el historial completo de un alumno.',
    ],
    fieldMeanings: [
      { field: 'Hoja principal', meaning: 'Incluye año calendario, institución, CUE, nivel, legajo, curso, alumno, tutor y documentación.' },
      { field: 'Hoja TRAZABILIDAD', meaning: 'Incorpora el detalle de usuario responsable de carga y última modificación de cada registro.' },
    ],
    availableActions: [
      'Seleccionar cualquiera de los 6 modos de exportación multianual.',
      'Previsualizar la cantidad de registros incluidos antes de descargar.',
      'Descargar el archivo .xlsx (la acción queda registrada automáticamente en Auditoría).',
    ],
    requiredPermissions: 'Requiere el permiso «Exportar a Excel» (o rol Administrador General).',
    typicalSteps: [
      'Seleccioná el tipo de exportación deseado.',
      'Definí el año, los años, el curso/división o el alumno según el modo elegido.',
      'Verificá el resumen previo y hacé clic en «Descargar archivo Excel».',
    ],
    suggestedQuestions: [
      '¿Cómo exporto una división específica a Excel?',
      '¿Cómo exporto el historial completo de un alumno?',
      '¿Qué incluye la hoja TRAZABILIDAD del Excel?',
    ],
    tourId: 'tour_export',
  },
  settings: {
    section: 'settings',
    moduleTitle: 'Ciclos y oferta',
    purpose:
      'Permite administrar los ciclos lectivos (años anteriores y futuros) y configurar la oferta académica de cada año: salas, grados, cursos, carreras, divisiones, turnos, orientaciones y cupos.',
    dataToComplete: [
      'Para un ciclo nuevo: año calendario, estado (Planificación, Abierto o Cerrado), notas y opción de copiar oferta del año anterior o cargar plantilla del nivel.',
      'Para una división nueva: curso/sala/grado, división, ciclo/trayecto, orientación, turno y cupo máximo.',
    ],
    fieldMeanings: [
      { field: 'Ciclo predeterminado', meaning: 'Es el año que se selecciona automáticamente al ingresar a la institución.' },
      { field: 'Oferta independiente por año', meaning: 'Agregar o editar divisiones en 2028 no modifica ni altera los registros guardados de 2027.' },
      { field: 'Copiar oferta', meaning: 'Replica cursos y divisiones de un año a otro para ahorrar tiempo de carga.' },
    ],
    availableActions: [
      'Crear ciclos lectivos pasados o futuros y cambiar su estado.',
      'Definir el ciclo lectivo activo predeterminado.',
      'Agregar, editar, activar/desactivar o eliminar divisiones sin inscripciones asociadas.',
      'Copiar la oferta completa entre años.',
    ],
    requiredPermissions:
      'Requiere permiso «Configurar oferta académica y ciclos» (Administrador General o Institucional).',
    typicalSteps: [
      'En la pestaña «Ciclos lectivos», creá el año calendario que necesitás (por ejemplo 2028).',
      'Elegí copiar la oferta del año anterior o aplicar la plantilla del nivel educativo.',
      'Pasá a «Oferta académica» para ajustar divisiones, turnos, orientaciones y cupos.',
    ],
    suggestedQuestions: [
      '¿Cómo agrego el ciclo lectivo 2028 sin alterar los datos de 2027?',
      '¿Cómo creo una nueva división o curso?',
      '¿Puedo copiar la oferta de un año a otro?',
    ],
    tourId: 'tour_settings',
  },
  institutions: {
    section: 'institutions',
    moduleTitle: 'Instituciones',
    purpose:
      'Administra el perfil completo de cada establecimiento educativo: nombre oficial, CUE, nivel y modalidad de Tucumán, dirección, autoridades, escudo oficial (PNG/JPG/SVG) y plantilla de formulario/PDF.',
    dataToComplete: [
      'Identidad institucional: nombre oficial, abreviado, CUE, nivel educativo, modalidad, localidad, departamento y dirección.',
      'Autoridades y contacto: director/a, vicedirector/a, teléfono y correo institucional.',
      'Escudo institucional en formato PNG, JPG o SVG y configuración de campos de la plantilla.',
    ],
    fieldMeanings: [
      { field: 'Escudo institucional', meaning: 'Se muestra automáticamente en el menú, encabezados, vistas y fichas PDF A4.' },
      { field: 'Plantilla por nivel', meaning: 'Define qué bloques aparecen en los formularios y en la ficha PDF (por ejemplo bloques familiares, transporte, repitente o campos personalizados).' },
    ],
    availableActions: [
      'Editar datos oficiales, autoridades, escudo y plantilla de la institución activa.',
      'Crear nuevas instituciones con el asistente guiado (solo Administrador General).',
      'Alternar entre establecimientos registrados (solo Administrador General).',
    ],
    requiredPermissions:
      'Administrador General puede crear y administrar todas las instituciones. Administrador Institucional puede editar su propio establecimiento.',
    typicalSteps: [
      'Verificá que estés editando la institución correcta.',
      'Actualizá los datos oficiales, cargá el escudo institucional y revisá la plantilla del nivel.',
      'Pulsá «Guardar cambios» para que la identidad se refleje en toda la plataforma y en los PDF.',
    ],
    suggestedQuestions: [
      '¿Cómo cargo o cambio el escudo de la escuela?',
      '¿Cómo creo una nueva institución educativa?',
      '¿Cómo personalizo los campos de la ficha según el nivel educativo?',
    ],
    tourId: 'tour_institutions',
  },
  users: {
    section: 'users',
    moduleTitle: 'Usuarios y roles',
    purpose:
      'Controla qué cuentas pueden ingresar a la plataforma, a qué establecimiento pertenecen, qué rol cumplen y qué permisos granulares tienen habilitados.',
    dataToComplete: [
      'Para invitar o habilitar un usuario: correo electrónico de Google, nombre completo, nombre de usuario, cargo, institución, rol y permisos.',
    ],
    fieldMeanings: [
      { field: 'Administrador General', meaning: 'Gestiona todas las instituciones, usuarios globales, configuración del asistente y contenidos generales.' },
      { field: 'Administrador Institucional', meaning: 'Administra su establecimiento, ciclos, oferta, usuarios de su escuela y contenidos institucionales.' },
      { field: 'Personal Administrativo', meaning: 'Opera inscripciones, reinscripciones, alumnos, fichas PDF y exportaciones según permisos.' },
      { field: 'Consulta', meaning: 'Acceso de solo lectura para consultar matrícula e informes sin modificar registros.' },
    ],
    availableActions: [
      'Pre-autorizar nuevos usuarios por correo electrónico (invitaciones activas).',
      'Editar rol, estado (activo/inactivo) y permisos granulares de usuarios registrados.',
      'Desactivar cuentas sin perder el historial de auditoría de lo que realizaron.',
    ],
    requiredPermissions: 'Requiere permiso «Gestionar usuarios» (Administrador General o Institucional).',
    typicalSteps: [
      'Ingresá el correo electrónico del usuario y sus datos institucionales.',
      'Seleccioná el rol base y ajustá permisos específicos si es necesario.',
      'Guardá la autorización para que el usuario pueda ingresar con su cuenta de Google.',
    ],
    suggestedQuestions: [
      '¿Cómo agrego un nuevo usuario administrativo?',
      '¿Qué diferencia hay entre Administrador Institucional y Personal Administrativo?',
      '¿Cómo desactivo el acceso de un usuario sin borrar sus registros?',
    ],
    tourId: 'tour_users',
  },
  audit: {
    section: 'audit',
    moduleTitle: 'Auditoría',
    purpose:
      'Muestra el registro histórico inmutable de todas las acciones administrativas realizadas en la institución: altas, modificaciones, cambios de curso, bajas, PDF generados, exportaciones Excel y cambios de configuración.',
    dataToComplete: [
      'Es una pantalla de consulta y control: solo aplicá filtros por texto, tipo de acción o usuario responsable.',
    ],
    fieldMeanings: [
      { field: 'Registro inmutable', meaning: 'Los eventos de auditoría no pueden modificarse ni eliminarse para garantizar trazabilidad real.' },
      { field: 'Actor responsable', meaning: 'Identifica nombre completo, correo electrónico y rol de quien ejecutó cada operación.' },
    ],
    availableActions: [
      'Filtrar eventos por tipo de acción, responsable o texto libre.',
      'Consultar fecha, hora y detalle exacto de cada cambio.',
      'Exportar el listado de auditoría a Excel.',
    ],
    requiredPermissions:
      'Disponible para Administrador General, Administrador Institucional o usuarios con permiso «Ver auditoría».',
    typicalSteps: [
      'Filtrá por tipo de evento (por ejemplo creación, cambio de curso o generación de PDF).',
      'Buscá por apellido del alumno, número de inscripción o nombre del usuario responsable.',
      'Si necesitás respaldo administrativo, exportá el reporte de auditoría.',
    ],
    suggestedQuestions: [
      '¿Cómo sé quién creó o modificó una inscripción?',
      '¿Se pueden borrar registros de auditoría?',
      '¿Quedan registradas las descargas de PDF y Excel?',
    ],
    tourId: 'tour_audit',
  },
  help: {
    section: 'help',
    moduleTitle: 'Centro de ayuda',
    purpose:
      'Reúne todos los tutoriales paso a paso, guías rápidas, preguntas frecuentes, soluciones a problemas comunes, recorridos interactivos y (para administradores) la gestión de la base de conocimientos y del Asistente Virtual.',
    dataToComplete: [
      'Usá el buscador o los filtros por módulo y estado (pendientes / completados) para encontrar el instructivo que necesitás.',
    ],
    fieldMeanings: [
      { field: 'Progreso de capacitación', meaning: 'Registra automáticamente qué tutoriales y recorridos interactivos ya completaste.' },
      { field: 'Recorrido interactivo', meaning: 'Inicia «Aprender a usar esta sección» directamente sobre los controles reales de cada pantalla.' },
      { field: 'Administración de contenidos', meaning: 'Permite a los administradores crear artículos, FAQs, manuales y configurar el nombre del asistente.' },
    ],
    availableActions: [
      'Buscar y leer tutoriales paso a paso con objetivo, requisitos, pasos y errores frecuentes.',
      'Marcar tutoriales como completados o pendientes.',
      'Iniciar recorridos interactivos en cualquier módulo habilitado.',
      'Abrir el Asistente Virtual con una consulta contextual.',
    ],
    requiredPermissions:
      'El Centro de ayuda está disponible para todos los usuarios. La pestaña de administración requiere rol Administrador General o Institucional.',
    typicalSteps: [
      'Buscá el procedimiento que deseás aprender o filtrá por módulo.',
      'Leé los pasos o iniciá el recorrido interactivo sobre la pantalla real.',
      'Marcá el tutorial como completado al finalizar o consultá al Asistente Virtual si te queda alguna duda.',
    ],
    suggestedQuestions: [
      '¿Cómo inicio un recorrido interactivo guiado?',
      '¿Cómo puedo administrar artículos o cambiar el nombre del asistente?',
    ],
    tourId: 'tour_help',
  },
};

/**
 * 16 Complete Step-by-Step Tutorials + FAQs + Quick Guides + Troubleshooting
 * Synchronized strictly with the actual modules of this platform.
 */
export const BUILT_IN_KNOWLEDGE_BASE: HelpContentItem[] = [
  // 1. Cómo ingresar a la plataforma
  {
    id: 'tut_ingresar_plataforma',
    scope: 'general',
    institutionId: 'GLOBAL',
    contentType: 'tutorial',
    module: 'general',
    educationLevels: [],
    targetRoles: [],
    title: 'Cómo ingresar a la plataforma',
    summary: 'Procedimiento de inicio de sesión seguro con cuenta de Google autorizada y verificación de permisos.',
    body: 'El acceso a la plataforma utiliza autenticación con cuenta institucional o autorizada de Google. Cada usuario recibe permisos según su rol asignado por la administración.',
    objective: 'Iniciar sesión de forma segura y verificar que estés trabajando en la institución y el ciclo lectivo correctos.',
    prerequisites: 'Contar con una cuenta de correo de Google previamente habilitada por el Administrador General o Institucional.',
    steps: [
      { title: 'Abrir la pantalla de ingreso', detail: 'Al abrir la plataforma sin sesión activa verás la portada institucional con el botón «Ingresar con Google».' },
      { title: 'Seleccionar tu cuenta autorizada', detail: 'Hacé clic en «Ingresar con Google» y elegí exactamente el correo electrónico que fue dado de alta en Usuarios y roles.' },
      { title: 'Verificación automática de perfil', detail: 'El sistema valida tu rol, estado de cuenta (activo) e institución asignada.' },
      { title: 'Comprobar establecimiento y ciclo activo', detail: 'Una vez dentro, verificá el nombre de la escuela en el menú lateral y el ciclo lectivo activo en la barra superior.' },
    ],
    expectedResult: 'Accedés al Panel principal con los módulos habilitados para tu rol y el establecimiento correspondiente.',
    commonErrors: [
      { problem: 'Aparece el mensaje «Cuenta no autorizada».', solution: 'Confirmá que elegiste el correo correcto o pedí al Administrador Institucional que registre tu correo en «Usuarios y roles».' },
      { problem: 'Aparece «Cuenta desactivada».', solution: 'Tu usuario figura en estado inactivo. Solicitá la reactivación al Administrador de la institución.' },
    ],
    keywords: ['ingresar', 'login', 'sesion', 'google', 'acceso', 'autorizada', 'contraseña'],
    active: true,
    isBuiltIn: true,
    tourId: 'tour_dashboard',
    referencePreview: {
      screenLabel: 'Portada de ingreso y barra superior',
      highlightedControls: ['Ingresar con Google', 'Selector de ciclo lectivo', 'Menú lateral de módulos'],
      routeHint: 'Inicio → Panel principal',
    },
    updatedByUid: 'system',
    updatedByName: 'Documentación Oficial',
    updatedAtIso: '2026-12-17',
  },

  // 2. Cómo configurar una institución
  {
    id: 'tut_configurar_institucion',
    scope: 'general',
    institutionId: 'GLOBAL',
    contentType: 'tutorial',
    module: 'institutions',
    educationLevels: [],
    targetRoles: ['ADMINISTRADOR_GENERAL', 'ADMINISTRADOR_INSTITUCIONAL'],
    title: 'Cómo configurar una institución',
    summary: 'Alta y edición de datos oficiales, CUE, nivel educativo, autoridades, escudo y plantilla de ficha.',
    body: 'Cada establecimiento de Tucumán posee su propio perfil independiente. Toda la identidad configurada se aplica automáticamente a encabezados, formularios, fichas PDF y archivos Excel.',
    objective: 'Dejar configurado el perfil oficial de la institución, su escudo y la plantilla acorde a su nivel educativo.',
    prerequisites: 'Tener rol de Administrador General (para crear o editar cualquier establecimiento) o Administrador Institucional (para editar el propio). Tener el escudo en PNG, JPG o SVG si deseás cargarlo.',
    steps: [
      { title: 'Abrir el módulo Instituciones', detail: 'En el menú lateral, dentro de Administración, hacé clic en «Instituciones».' },
      { title: 'Crear o seleccionar establecimiento', detail: 'Si sos Administrador General podés pulsar «Nueva institución» para abrir el asistente de 7 pasos, o editar directamente la institución activa.' },
      { title: 'Completar datos oficiales y autoridades', detail: 'Cargá nombre oficial, nombre abreviado, CUE, nivel educativo, modalidad, departamento, localidad, dirección, teléfono, correo y autoridades (director/a y vicedirector/a).' },
      { title: 'Subir escudo o logotipo', detail: 'En la sección de identidad visual, seleccioná un archivo PNG, JPG o SVG válido; el sistema lo valida y optimiza de forma segura.' },
      { title: 'Ajustar plantilla del nivel y guardar', detail: 'Revisá los bloques visibles de la ficha (datos familiares, transporte, repitente, documentación requerida y campos personalizados) y pulsá «Guardar cambios».' },
    ],
    expectedResult: 'El nombre, nivel y escudo aparecen en el menú lateral y se reflejan automáticamente en todas las fichas PDF y planillas Excel.',
    commonErrors: [
      { problem: 'El archivo del escudo es rechazado.', solution: 'Verificá que sea PNG, JPG o SVG válido y no supere el tamaño máximo permitido.' },
      { problem: 'No veo el botón «Nueva institución».', solution: 'La creación de nuevos establecimientos está reservada exclusivamente al Administrador General.' },
    ],
    keywords: ['institucion', 'escuela', 'cue', 'escudo', 'logo', 'nivel', 'modalidad', 'director', 'plantilla'],
    active: true,
    isBuiltIn: true,
    tourId: 'tour_institutions',
    requiredPermission: 'canManageInstitutions',
    referencePreview: {
      screenLabel: 'Administración → Instituciones',
      highlightedControls: ['Nueva institución', 'Cargar escudo PNG/JPG/SVG', 'Plantilla por nivel', 'Guardar cambios'],
      routeHint: 'Menú lateral → Instituciones',
    },
    updatedByUid: 'system',
    updatedByName: 'Documentación Oficial',
    updatedAtIso: '2026-12-17',
  },

  // 3. Cómo crear usuarios y asignar permisos
  {
    id: 'tut_crear_usuarios_permisos',
    scope: 'general',
    institutionId: 'GLOBAL',
    contentType: 'tutorial',
    module: 'users',
    educationLevels: [],
    targetRoles: ['ADMINISTRADOR_GENERAL', 'ADMINISTRADOR_INSTITUCIONAL'],
    title: 'Cómo crear usuarios y asignar permisos',
    summary: 'Alta de usuarios autorizados, asignación de roles (General, Institucional, Administrativo, Consulta) y permisos granulares.',
    body: 'La gestión de usuarios utiliza pre-autorización por correo de Google. Apenas el usuario ingresa por primera vez, su cuenta adopta automáticamente el rol, la institución y los permisos definidos.',
    objective: 'Autorizar personal en la plataforma con el nivel exacto de acceso que necesita.',
    prerequisites: 'Contar con permiso de gestión de usuarios (Administrador General o Administrador Institucional) y conocer el correo electrónico de Google de la persona.',
    steps: [
      { title: 'Ingresar a Usuarios y roles', detail: 'Desde el menú lateral, en Administración, seleccioná «Usuarios y roles».' },
      { title: 'Completar el formulario de nueva autorización', detail: 'Cargá correo de Google, nombre completo, nombre de usuario y cargo (por ejemplo Secretaria, Preceptor/a o Director/a).' },
      { title: 'Asignar institución y rol', detail: 'Elegí la institución correspondiente y el rol base: Administrador Institucional, Personal Administrativo o Consulta.' },
      { title: 'Revisar permisos granulares', detail: 'Verificá las casillas de permisos (crear/editar/eliminar inscripciones, generar PDF, exportar Excel, configurar oferta, ver auditoría).' },
      { title: 'Guardar autorización', detail: 'Pulsá «Autorizar usuario». Quedará listado en invitaciones pendientes hasta que inicie sesión por primera vez.' },
    ],
    expectedResult: 'El usuario puede ingresar inmediatamente con su cuenta de Google y verá únicamente su establecimiento y los módulos autorizados.',
    commonErrors: [
      { problem: 'El usuario dice que no puede entrar aunque ya lo cargué.', solution: 'Verificá que el correo esté escrito sin errores de tipeo y que su estado figure como «Activo».' },
      { problem: 'Un Administrador Institucional no puede asignar rol Administrador General.', solution: 'Por seguridad, solo un Administrador General puede otorgar permisos de nivel global.' },
    ],
    keywords: ['usuarios', 'roles', 'permisos', 'invitacion', 'administrativo', 'consulta', 'desactivar'],
    active: true,
    isBuiltIn: true,
    tourId: 'tour_users',
    requiredPermission: 'canManageUsers',
    referencePreview: {
      screenLabel: 'Administración → Usuarios y roles',
      highlightedControls: ['Formulario de invitación', 'Selector de rol', 'Matriz de permisos', 'Estado Activo/Inactivo'],
      routeHint: 'Menú lateral → Usuarios y roles',
    },
    updatedByUid: 'system',
    updatedByName: 'Documentación Oficial',
    updatedAtIso: '2026-12-17',
  },

  // 4. Cómo configurar un año de inscripción
  {
    id: 'tut_configurar_anio',
    scope: 'general',
    institutionId: 'GLOBAL',
    contentType: 'tutorial',
    module: 'settings',
    educationLevels: [],
    targetRoles: ['ADMINISTRADOR_GENERAL', 'ADMINISTRADOR_INSTITUCIONAL'],
    title: 'Cómo configurar un año de inscripción',
    summary: 'Creación de ciclos lectivos anteriores o futuros (2027, 2028, 2029...) y selección del ciclo predeterminado.',
    body: 'La plataforma es multianual: cada ciclo lectivo conserva su propia matrícula y oferta académica de manera independiente sin sobrescribir años previos.',
    objective: 'Crear un nuevo año calendario de inscripción y dejarlo listo para recibir matrícula.',
    prerequisites: 'Tener permiso para configurar ciclos y oferta académica.',
    steps: [
      { title: 'Abrir Ciclos y oferta', detail: 'Hacé clic en «Ciclos y oferta» en el menú lateral y verificá que estés en la pestaña «Ciclos lectivos».' },
      { title: 'Ingresar el nuevo año calendario', detail: 'Escribí el número de año (por ejemplo 2028 o 2029), elegí su estado (Planificación, Abierto o Cerrado) y agregá notas opcionales.' },
      { title: 'Elegir base de oferta académica', detail: 'Indicá si querés copiar automáticamente la oferta de un año ya existente o generar la plantilla estándar del nivel educativo.' },
      { title: 'Crear ciclo y marcar predeterminado', detail: 'Pulsá «Crear ciclo lectivo». Si deseás que sea el año principal al iniciar sesión, hacé clic en «Definir como predeterminado».' },
    ],
    expectedResult: 'El nuevo año aparece disponible en el selector superior de ciclo lectivo y en los formularios de inscripción.',
    commonErrors: [
      { problem: 'El año ya existe en el sistema.', solution: 'No es necesario duplicarlo; podés cambiar su estado a «Abierto» o editar sus notas desde el listado.' },
    ],
    keywords: ['año', 'ciclo', 'lectivo', '2027', '2028', 'multianual', 'predeterminado', 'cerrado', 'abierto'],
    active: true,
    isBuiltIn: true,
    tourId: 'tour_settings',
    requiredPermission: 'canConfigureAcademic',
    referencePreview: {
      screenLabel: 'Administración → Ciclos y oferta → Ciclos lectivos',
      highlightedControls: ['Nuevo ciclo lectivo', 'Copiar oferta del año anterior', 'Definir como predeterminado'],
      routeHint: 'Menú lateral → Ciclos y oferta',
    },
    updatedByUid: 'system',
    updatedByName: 'Documentación Oficial',
    updatedAtIso: '2026-12-17',
  },

  // 5. Cómo crear cursos, grados, divisiones, salas o carreras
  {
    id: 'tut_crear_cursos_divisiones',
    scope: 'general',
    institutionId: 'GLOBAL',
    contentType: 'tutorial',
    module: 'settings',
    educationLevels: [],
    targetRoles: ['ADMINISTRADOR_GENERAL', 'ADMINISTRADOR_INSTITUCIONAL'],
    title: 'Cómo crear cursos, grados, divisiones, salas o carreras',
    summary: 'Administración de la oferta educativa por ciclo lectivo adaptada al nivel de cada institución.',
    body: 'Cada año calendario puede tener su propia combinación de salas (Inicial), grados (Primaria), años/divisiones (Secundaria/Técnica), comisiones/carreras (Superior) o grupos (Especial/EPJA).',
    objective: 'Agregar, editar o replicar divisiones y cupos para un ciclo lectivo sin afectar años anteriores.',
    prerequisites: 'Tener creado el ciclo lectivo correspondiente y contar con permiso de configuración académica.',
    steps: [
      { title: 'Ir a la pestaña Oferta académica', detail: 'Dentro de «Ciclos y oferta», seleccioná la pestaña «Oferta académica».' },
      { title: 'Seleccionar el año a configurar', detail: 'Elegí el ciclo lectivo que deseás administrar (por ejemplo 2028).' },
      { title: 'Cargar datos de la nueva oferta', detail: 'Completá orden, nombre del curso/sala/grado/carrera, división (ej. A, B, Única), ciclo/trayecto, orientación o especialidad, turno y cupo máximo.' },
      { title: 'Guardar o copiar oferta de otro año', detail: 'Pulsá «Agregar división» para sumar una unidad, o utilizá «Copiar oferta desde otro año» para replicar toda la estructura rápidamente.' },
    ],
    expectedResult: 'La nueva división queda habilitada inmediatamente en el selector de cursos al registrar inscripciones de ese año.',
    commonErrors: [
      { problem: 'No me deja eliminar una división.', solution: 'Si la división ya tiene alumnos inscriptos, no puede borrarse para proteger la integridad de los datos; podés cambiar los alumnos de división o desactivarla.' },
    ],
    keywords: ['cursos', 'grados', 'salas', 'divisiones', 'carreras', 'oferta', 'turno', 'cupo', 'orientacion'],
    active: true,
    isBuiltIn: true,
    tourId: 'tour_settings',
    requiredPermission: 'canConfigureAcademic',
    referencePreview: {
      screenLabel: 'Administración → Ciclos y oferta → Oferta académica',
      highlightedControls: ['Selector de año', 'Formulario Nueva división', 'Copiar oferta entre años'],
      routeHint: 'Menú lateral → Ciclos y oferta → Oferta académica',
    },
    updatedByUid: 'system',
    updatedByName: 'Documentación Oficial',
    updatedAtIso: '2026-12-17',
  },

  // 6. Cómo registrar un alumno
  {
    id: 'tut_registrar_alumno',
    scope: 'general',
    institutionId: 'GLOBAL',
    contentType: 'tutorial',
    module: 'enrollments',
    educationLevels: [],
    targetRoles: [],
    title: 'Cómo registrar un alumno',
    summary: 'Alta completa de un alumno nuevo y su inscripción en el ciclo lectivo activo.',
    body: 'Al registrar un alumno por primera vez, el sistema crea su legajo permanente y su primera inscripción anual con trazabilidad automática del usuario responsable.',
    objective: 'Registrar correctamente un nuevo alumno asignándole curso/división, documentación y datos básicos.',
    prerequisites: 'Tener permiso para crear inscripciones y contar con al menos una división activa en el ciclo lectivo elegido.',
    steps: [
      { title: 'Pulsar «Nueva inscripción»', detail: 'Hacé clic en el botón azul «Nueva inscripción» ubicado en la esquina superior derecha de la barra principal o dentro de Inscripciones.' },
      { title: 'Verificar modo «Alumno nuevo»', detail: 'Asegurate de que esté seleccionada la opción para registrar un nuevo estudiante (no reinscripción).' },
      { title: 'Elegir año y división', detail: 'Seleccioná el ciclo lectivo, el curso/sala/grado/división, el tipo (Ingresante, Pase, Repitente) y el estado (Confirmada o Pendiente).' },
      { title: 'Completar datos personales del alumno', detail: 'Ingresá DNI, apellido, nombre, fecha de nacimiento, nacionalidad, domicilio, localidad, obra social y escuela de procedencia si corresponde.' },
      { title: 'Marcar documentación y guardar', detail: 'Tildá los documentos presentados (los que no marques quedarán como pendientes) y hacé clic en «Guardar inscripción».' },
    ],
    expectedResult: 'Se crea el legajo permanente, se asigna el número de inscripción correlativo y el alumno aparece de inmediato en el listado del año.',
    commonErrors: [
      { problem: 'El DNI ya está registrado en la institución.', solution: 'No dupliques al alumno: cambiá a la pestaña «Reinscribir alumno existente» dentro del mismo modal para reutilizar su legajo.' },
      { problem: 'No aparecen cursos en el desplegable.', solution: 'Verificá que el ciclo lectivo elegido tenga divisiones activas cargadas en «Ciclos y oferta».' },
    ],
    keywords: ['registrar', 'alumno', 'inscribir', 'nueva inscripcion', 'dni', 'legajo', 'ingresante'],
    active: true,
    isBuiltIn: true,
    tourId: 'tour_enrollments',
    requiredPermission: 'canCreateEnrollments',
    referencePreview: {
      screenLabel: 'Inscripciones → Modal Nueva inscripción',
      highlightedControls: ['Botón Nueva inscripción', 'Pestaña Alumno nuevo', 'Selector Curso/División', 'Guardar inscripción'],
      routeHint: 'Barra superior → Nueva inscripción',
    },
    updatedByUid: 'system',
    updatedByName: 'Documentación Oficial',
    updatedAtIso: '2026-12-17',
  },

  // 7. Cómo completar los datos familiares
  {
    id: 'tut_datos_familiares',
    scope: 'general',
    institutionId: 'GLOBAL',
    contentType: 'tutorial',
    module: 'enrollments',
    educationLevels: [],
    targetRoles: [],
    title: 'Cómo completar los datos familiares',
    summary: 'Carga del tutor responsable, datos de la madre y del padre (escolaridad, situación laboral, planes sociales y AUH).',
    body: 'La información familiar se organiza en secciones claras dentro del formulario de inscripción y alimenta automáticamente la Página 1 (tutor responsable) y la Página 2 (madre y padre) de la ficha PDF oficial.',
    objective: 'Registrar de manera ordenada los datos del tutor responsable, madre y padre sin inventar información faltante.',
    prerequisites: 'Tener abierto el formulario de Nueva inscripción o Editar inscripción (o el editor de legajo en Alumnos).',
    steps: [
      { title: 'Completar el bloque de Tutor responsable', detail: 'Ingresá apellido y nombre del tutor, vínculo (madre, padre, abuelo/a, tutor legal), DNI, teléfono principal, teléfono alternativo y correo electrónico.' },
      { title: 'Desplegar o avanzar a Datos de la Madre', detail: 'Completá nombre completo, DNI, fecha de nacimiento, teléfono, domicilio, nivel de escolaridad, ocupación, situación laboral, planes sociales y Asignación Universal por Hijo (AUH).' },
      { title: 'Completar Datos del Padre', detail: 'Registrá los mismos campos correspondientes al padre cuando se disponga de la información.' },
      { title: 'Dejar en blanco los datos no informados', detail: 'Si algún campo no fue provisto por la familia, dejalo vacío: en la ficha PDF aparecerá limpio para completar a mano si fuera necesario.' },
      { title: 'Guardar los cambios', detail: 'Confirmá con «Guardar» para que la ficha PDF refleje de inmediato todos los casilleros Sí/No marcados.' },
    ],
    expectedResult: 'Los datos del tutor, madre y padre quedan almacenados en el legajo del alumno y se vuelcan automáticamente en la Página 1 y Página 2 del PDF.',
    commonErrors: [
      { problem: 'No veo los bloques de Madre y Padre en mi institución.', solution: 'En niveles como Educación Superior o EPJA pueden estar ocultos por la plantilla del nivel. Un administrador puede habilitarlos en Instituciones → Plantilla.' },
    ],
    keywords: ['familia', 'tutor', 'madre', 'padre', 'auh', 'planes sociales', 'escolaridad', 'ocupacion', 'pagina 2'],
    active: true,
    isBuiltIn: true,
    tourId: 'tour_enrollments',
    requiredPermission: 'canEditEnrollments',
    referencePreview: {
      screenLabel: 'Formulario de Inscripción → Sección Familia y Tutores',
      highlightedControls: ['Tutor responsable', 'Bloque Madre (Escolaridad/AUH)', 'Bloque Padre (Escolaridad/AUH)'],
      routeHint: 'Inscripciones → Nueva o Editar inscripción',
    },
    updatedByUid: 'system',
    updatedByName: 'Documentación Oficial',
    updatedAtIso: '2026-12-17',
  },

  // 8. Cómo realizar una reinscripción
  {
    id: 'tut_reinscripcion',
    scope: 'general',
    institutionId: 'GLOBAL',
    contentType: 'tutorial',
    module: 'students',
    educationLevels: [],
    targetRoles: [],
    title: 'Cómo realizar una reinscripción',
    summary: 'Inscripción de un alumno existente en un nuevo ciclo lectivo reutilizando su legajo permanente sin perder su historial.',
    body: 'La reinscripción evita volver a cargar todos los datos personales del estudiante, permite actualizar domicilio, teléfonos o tutores y conserva intactas las inscripciones de años anteriores.',
    objective: 'Reinscribir a un alumno en un nuevo ciclo lectivo manteniendo su identificador permanente.',
    prerequisites: 'El alumno ya debe existir en la institución y el nuevo año calendario debe tener divisiones creadas.',
    steps: [
      { title: 'Ubicar al alumno', detail: 'Podés hacerlo desde «Alumnos e historial» (pulsando «Reinscribir» en su ficha) o desde «Nueva inscripción» eligiendo la pestaña «Reinscribir alumno existente».' },
      { title: 'Seleccionar el nuevo ciclo lectivo y curso', detail: 'Elegí el nuevo año (por ejemplo 2028) y la nueva división correspondiente (por ejemplo 2.º año A).' },
      { title: 'Revisar y actualizar datos vigentes', detail: 'Actualizá domicilio, teléfono o tutor únicamente si hubo cambios respecto del año anterior.' },
      { title: 'Verificar documentación del nuevo ciclo y guardar', detail: 'Confirmá la documentación requerida para el nuevo año y hacé clic en «Confirmar reinscripción».' },
    ],
    expectedResult: 'Se crea una nueva inscripción para el ciclo elegido vinculada al mismo legajo permanente, conservando sin cambios la inscripción de años previos.',
    commonErrors: [
      { problem: 'El sistema avisa que el alumno ya está inscripto en ese año.', solution: 'Un alumno no puede tener dos inscripciones duplicadas en el mismo ciclo lectivo. Editá su inscripción existente si necesitás cambiarlo de curso o división.' },
    ],
    keywords: ['reinscripcion', 'reinscribir', 'proximo año', 'promocion', 'legajo', 'reutilizar'],
    active: true,
    isBuiltIn: true,
    tourId: 'tour_students',
    requiredPermission: 'canCreateEnrollments',
    referencePreview: {
      screenLabel: 'Alumnos e historial → Botón Reinscribir',
      highlightedControls: ['Buscador de alumnos', 'Botón Reinscribir', 'Selector nuevo ciclo y curso'],
      routeHint: 'Menú lateral → Alumnos e historial',
    },
    updatedByUid: 'system',
    updatedByName: 'Documentación Oficial',
    updatedAtIso: '2026-12-17',
  },

  // 9. Cómo modificar información
  {
    id: 'tut_modificar_informacion',
    scope: 'general',
    institutionId: 'GLOBAL',
    contentType: 'tutorial',
    module: 'enrollments',
    educationLevels: [],
    targetRoles: [],
    title: 'Cómo modificar información',
    summary: 'Edición de datos del alumno, cambio de curso/división, actualización de documentación y registro automático en auditoría.',
    body: 'Toda modificación actualiza al instante las vistas y las fichas PDF, manteniendo intacto el usuario creador original y registrando quién efectuó la última modificación.',
    objective: 'Corregir datos, actualizar documentación presentada o cambiar de curso/división a un alumno inscripto.',
    prerequisites: 'Contar con permiso de edición de inscripciones («Editar inscripciones»).',
    steps: [
      { title: 'Localizar el registro a modificar', detail: 'En «Inscripciones», usá el buscador o los filtros de curso/división para encontrar al alumno.' },
      { title: 'Abrir el editor de inscripción', detail: 'Hacé clic en el ícono de editar («Editar») en la fila del alumno.' },
      { title: 'Aplicar los cambios necesarios', detail: 'Modificá curso/división, estado, documentación presentada, observaciones o datos personales/familiares.' },
      { title: 'Guardar y verificar trazabilidad', detail: 'Pulsá «Guardar cambios». El sistema clasifica automáticamente el tipo de cambio (Cambio de curso, Cambio de estado o Modificación de datos) y lo guarda en Auditoría.' },
    ],
    expectedResult: 'Los cambios quedan aplicados en el listado y en la ficha PDF, conservando el responsable original de alta y registrando tu usuario como última modificación.',
    commonErrors: [
      { problem: 'No aparece el botón de editar.', solution: 'Tu cuenta tiene rol de Consulta o no posee el permiso «Editar inscripciones». Solicitá revisión al administrador.' },
    ],
    keywords: ['modificar', 'editar', 'corregir', 'cambio de curso', 'cambio de division', 'actualizar', 'baja'],
    active: true,
    isBuiltIn: true,
    tourId: 'tour_enrollments',
    requiredPermission: 'canEditEnrollments',
    referencePreview: {
      screenLabel: 'Inscripciones → Acción Editar',
      highlightedControls: ['Buscador', 'Botón Editar', 'Guardar cambios'],
      routeHint: 'Menú lateral → Inscripciones',
    },
    updatedByUid: 'system',
    updatedByName: 'Documentación Oficial',
    updatedAtIso: '2026-12-17',
  },

  // 10. Cómo consultar historiales
  {
    id: 'tut_consultar_historiales',
    scope: 'general',
    institutionId: 'GLOBAL',
    contentType: 'tutorial',
    module: 'students',
    educationLevels: [],
    targetRoles: [],
    title: 'Cómo consultar historiales',
    summary: 'Consulta de la trayectoria completa de cada estudiante a lo largo de distintos años calendario.',
    body: 'Cada alumno tiene una vista unificada donde figuran todas sus inscripciones históricas ordenadas por ciclo lectivo, con curso, división, estado, documentación y usuario responsable.',
    objective: 'Consultar la trayectoria académica multianual de un alumno y acceder a sus fichas de años anteriores.',
    prerequisites: 'Acceso activo a la institución (disponible incluso para rol Consulta).',
    steps: [
      { title: 'Ingresar a Alumnos e historial', detail: 'Hacé clic en «Alumnos e historial» en el menú lateral (o en el nombre del alumno desde el listado de Inscripciones).' },
      { title: 'Buscar al estudiante', detail: 'Escribí su apellido, nombre, DNI o código de legajo permanente en el buscador.' },
      { title: 'Revisar la línea de tiempo anual', detail: 'En el panel derecho verás sus datos vigentes y el bloque «Historial de inscripciones por año» con cada ciclo cursado.' },
      { title: 'Abrir PDF o exportar historial', detail: 'Desde cada año del historial podés abrir su ficha PDF correspondiente, o exportar todo su recorrido en Excel.' },
    ],
    expectedResult: 'Visualizás todos los años en los que el alumno estuvo inscripto sin perder información histórica.',
    commonErrors: [
      { problem: 'El alumno no aparece al buscarlo.', solution: 'Comprobá que estés posicionado en la institución correcta y revisá que no haya espacios o puntos extra en el DNI.' },
    ],
    keywords: ['historial', 'trayectoria', 'años anteriores', 'legajo', 'consultar', 'alumnos'],
    active: true,
    isBuiltIn: true,
    tourId: 'tour_students',
    referencePreview: {
      screenLabel: 'Alumnos e historial → Panel de trayectoria',
      highlightedControls: ['Buscador de legajos', 'Tarjeta de datos vigentes', 'Historial multianual'],
      routeHint: 'Menú lateral → Alumnos e historial',
    },
    updatedByUid: 'system',
    updatedByName: 'Documentación Oficial',
    updatedAtIso: '2026-12-17',
  },

  // 11. Cómo generar una ficha PDF
  {
    id: 'tut_generar_ficha_pdf',
    scope: 'general',
    institutionId: 'GLOBAL',
    contentType: 'tutorial',
    module: 'pdf',
    educationLevels: [],
    targetRoles: [],
    title: 'Cómo generar una ficha PDF',
    summary: 'Vista previa y generación automática de la ficha institucional A4 de dos páginas con los datos guardados.',
    body: 'Las fichas PDF se generan directamente desde los datos reales de la inscripción, conservando encabezado institucional, escudo, casilleros Sí/No, checklist de documentación, espacios de firma manuscrita y pie de trazabilidad.',
    objective: 'Generar una ficha oficial en formato A4 lista para imprimir o archivar digitalmente.',
    prerequisites: 'Contar con permiso «Generar fichas PDF» y tener la inscripción guardada.',
    steps: [
      { title: 'Ubicar el botón «Generar ficha PDF»', detail: 'Está disponible en tres lugares: en el listado de Inscripciones, dentro de la ficha del alumno en Alumnos e historial, y dentro del editor de inscripción.' },
      { title: 'Revisar la vista previa de 2 páginas', detail: 'Al pulsarlo se abre la vista previa oficial con Página 1 (alumno, documentación y tutor) y Página 2 (madre, padre y firmas).' },
      { title: 'Cambiar de año si el alumno tiene varios ciclos', detail: 'En la parte superior de la vista previa podés alternar entre las inscripciones de distintos años del mismo alumno.' },
      { title: 'Descargar o imprimir en A4', detail: 'Pulsá «Descargar PDF» para guardar el archivo o «Imprimir» para enviarlo directamente en hoja tamaño A4.' },
    ],
    expectedResult: 'Se genera un archivo PDF institucional de 2 páginas en A4 fiel al modelo de la institución y queda registrada la generación en Auditoría.',
    commonErrors: [
      { problem: 'Falta un dato en la ficha PDF.', solution: 'El sistema nunca inventa información: editá la inscripción o el legajo del alumno, guardá los cambios y volvé a abrir la vista previa.' },
    ],
    keywords: ['pdf', 'ficha', 'a4', 'imprimir', 'generar ficha pdf', 'dos paginas', 'firmas'],
    active: true,
    isBuiltIn: true,
    tourId: 'tour_pdf',
    requiredPermission: 'canGeneratePdf',
    referencePreview: {
      screenLabel: 'Vista previa de Ficha PDF A4',
      highlightedControls: ['Botón Generar ficha PDF', 'Selector de año en vista previa', 'Descargar PDF / Imprimir A4'],
      routeHint: 'Inscripciones / Alumnos / Fichas PDF',
    },
    updatedByUid: 'system',
    updatedByName: 'Documentación Oficial',
    updatedAtIso: '2026-12-17',
  },

  // 12. Cómo descargar fichas individuales
  {
    id: 'tut_descargar_fichas_individuales',
    scope: 'general',
    institutionId: 'GLOBAL',
    contentType: 'tutorial',
    module: 'pdf',
    educationLevels: [],
    targetRoles: [],
    title: 'Cómo descargar fichas individuales',
    summary: 'Descarga rápida de un archivo PDF individual con nombre estandarizado y resguardo de privacidad.',
    body: 'Podés descargar la ficha PDF de un alumno puntual desde el módulo Fichas PDF, desde Inscripciones o desde Alumnos e historial.',
    objective: 'Guardar en tu equipo el PDF individual de un alumno para archivo o impresión.',
    prerequisites: 'Permiso «Generar fichas PDF».',
    steps: [
      { title: 'Ingresar a Fichas PDF o Inscripciones', detail: 'Seleccioná el ciclo lectivo correspondiente y ubicá al alumno mediante el buscador.' },
      { title: 'Abrir la ficha del alumno', detail: 'Hacé clic en el botón de PDF o «Ver ficha PDF» de la fila del alumno.' },
      { title: 'Descargar el archivo', detail: 'Dentro del visor, presioná «Descargar PDF». El archivo se guarda automáticamente sin incluir DNI ni CUIL en el nombre.' },
    ],
    expectedResult: 'El PDF individual queda descargado en la carpeta de descargas de tu dispositivo listo para imprimir o archivar.',
    commonErrors: [
      { problem: 'El navegador bloquea la descarga.', solution: 'Verificá que el navegador permita descargas desde la dirección de la plataforma y volvé a pulsar «Descargar PDF».' },
    ],
    keywords: ['descargar', 'individual', 'pdf', 'archivo', 'comprobante'],
    active: true,
    isBuiltIn: true,
    tourId: 'tour_pdf',
    requiredPermission: 'canGeneratePdf',
    referencePreview: {
      screenLabel: 'Fichas PDF → Descarga individual',
      highlightedControls: ['Filtro por año y alumno', 'Botón Ver / PDF', 'Descargar PDF'],
      routeHint: 'Menú lateral → Fichas PDF',
    },
    updatedByUid: 'system',
    updatedByName: 'Documentación Oficial',
    updatedAtIso: '2026-12-17',
  },

  // 13. Cómo generar archivos ZIP
  {
    id: 'tut_generar_zip',
    scope: 'general',
    institutionId: 'GLOBAL',
    contentType: 'tutorial',
    module: 'pdf',
    educationLevels: [],
    targetRoles: [],
    title: 'Cómo generar archivos ZIP',
    summary: 'Descarga masiva de múltiples fichas PDF empaquetadas en un único archivo .zip por curso, división o selección.',
    body: 'Cuando necesitás imprimir o archivar todas las fichas de un curso, división o de todo el ciclo lectivo, la generación en lote crea cada PDF individual y los comprime en un archivo ZIP.',
    objective: 'Obtener un archivo ZIP con todas las fichas PDF del grupo filtrado o seleccionado.',
    prerequisites: 'Permiso «Generar fichas PDF» y al menos una inscripción en el grupo seleccionado.',
    steps: [
      { title: 'Abrir el módulo Fichas PDF', detail: 'Seleccioná «Fichas PDF» en el menú lateral (también podés generar un ZIP desde Inscripciones filtradas).' },
      { title: 'Filtrar el grupo deseado', detail: 'Elegí el ciclo lectivo y, si querés un grupo específico, filtrá por curso y división.' },
      { title: 'Seleccionar alumnos o todo el listado', detail: 'Podés tildar alumnos puntuales con las casillas o dejar la selección completa del filtro actual.' },
      { title: 'Generar el paquete ZIP', detail: 'Hacé clic en «Descargar paquete ZIP». Aguardá la barra de progreso mientras se arman los PDF.' },
    ],
    expectedResult: 'Se descarga un único archivo .zip que contiene todas las fichas PDF individuales organizadas y listas para imprimir.',
    commonErrors: [
      { problem: 'El ZIP tarda varios segundos en generarse.', solution: 'Es normal cuando el lote supera los 30 alumnos porque cada ficha A4 de dos páginas se genera con el escudo institucional. No cierres la pestaña hasta que finalice la barra de progreso.' },
    ],
    keywords: ['zip', 'lote', 'masivo', 'paquete', 'varias fichas', 'division completa'],
    active: true,
    isBuiltIn: true,
    tourId: 'tour_pdf',
    requiredPermission: 'canGeneratePdf',
    referencePreview: {
      screenLabel: 'Fichas PDF → Generación masiva en ZIP',
      highlightedControls: ['Filtro Curso y División', 'Casillas de selección', 'Botón Descargar paquete ZIP'],
      routeHint: 'Menú lateral → Fichas PDF',
    },
    updatedByUid: 'system',
    updatedByName: 'Documentación Oficial',
    updatedAtIso: '2026-12-17',
  },

  // 14. Cómo exportar información a Excel
  {
    id: 'tut_exportar_excel',
    scope: 'general',
    institutionId: 'GLOBAL',
    contentType: 'tutorial',
    module: 'export',
    educationLevels: [],
    targetRoles: [],
    title: 'Cómo exportar información a Excel',
    summary: 'Exportación multianual a archivos .xlsx por año, varios años, curso, división o historial de alumno con trazabilidad.',
    body: 'El módulo Exportar a Excel genera planillas ordenadas que incluyen los datos institucionales (nombre, CUE, nivel), el año calendario de cada registro y una hoja dedicada de trazabilidad.',
    objective: 'Generar y descargar planillas Excel filtradas según la necesidad administrativa o ministerial.',
    prerequisites: 'Contar con el permiso «Exportar a Excel».',
    steps: [
      { title: 'Entrar a Exportar a Excel', detail: 'En el menú lateral hacé clic en «Exportar a Excel».' },
      { title: 'Elegir el alcance de exportación', detail: 'Seleccioná una de las 6 opciones: Todos los años, Un año determinado, Varios años seleccionados, Un curso específico, Una división específica o Historial completo de un alumno.' },
      { title: 'Configurar el filtro del alcance', detail: 'Según la opción elegida, marcá los años, el curso, la división o buscá al alumno.' },
      { title: 'Revisar el resumen y descargar', detail: 'Verificá la cantidad de registros que se incluirán y presioná «Descargar Excel (.xlsx)».' },
    ],
    expectedResult: 'Se descarga un archivo .xlsx con la planilla completa y la hoja TRAZABILIDAD, y queda asentada la exportación en Auditoría.',
    commonErrors: [
      { problem: 'El botón de descarga aparece deshabilitado.', solution: 'Verificá que el filtro elegido contenga al menos un registro de inscripción.' },
    ],
    keywords: ['excel', 'xlsx', 'exportar', 'planilla', 'multianual', 'trazabilidad', 'reporte'],
    active: true,
    isBuiltIn: true,
    tourId: 'tour_export',
    requiredPermission: 'canExportExcel',
    referencePreview: {
      screenLabel: 'Exportar a Excel → Modos multianuales',
      highlightedControls: ['Selector de alcance', 'Filtros por año/curso/alumno', 'Descargar Excel (.xlsx)'],
      routeHint: 'Menú lateral → Exportar a Excel',
    },
    updatedByUid: 'system',
    updatedByName: 'Documentación Oficial',
    updatedAtIso: '2026-12-17',
  },

  // 15. Cómo consultar informes
  {
    id: 'tut_consultar_informes',
    scope: 'general',
    institutionId: 'GLOBAL',
    contentType: 'tutorial',
    module: 'comparison',
    educationLevels: [],
    targetRoles: [],
    title: 'Cómo consultar informes',
    summary: 'Lectura de estadísticas del ciclo activo y comparación interanual de matrícula y documentación.',
    body: 'La plataforma combina indicadores inmediatos en el Panel principal con comparativas gráficas y numéricas entre años en Comparativa anual.',
    objective: 'Analizar la matrícula actual y comparar tendencias entre distintos ciclos lectivos.',
    prerequisites: 'Acceso activo a la institución y al menos un ciclo lectivo con inscripciones cargadas.',
    steps: [
      { title: 'Revisar el Panel principal', detail: 'Consultá matrícula total del año activo, ocupación de cupos por división y estado de documentación.' },
      { title: 'Abrir Comparativa anual', detail: 'Ingresá a «Comparativa anual» desde el menú lateral para contrastar múltiples ciclos lectivos.' },
      { title: 'Seleccionar los años a comparar', detail: 'Activá o desactivá los botones de años calendario para enfocarte en el período deseado.' },
      { title: 'Exportar informe comparativo', detail: 'Si contás con permiso de Excel, descargá la tabla comparativa para presentaciones o informes directivos.' },
    ],
    expectedResult: 'Obtenés métricas claras por curso, división y año para la toma de decisiones institucionales.',
    commonErrors: [
      { problem: 'Solo aparece un año en la comparativa.', solution: 'Creá ciclos adicionales en «Ciclos y oferta» o cargá inscripciones en otros años para visualizar la curva interanual.' },
    ],
    keywords: ['informes', 'estadisticas', 'comparativa', 'graficos', 'matricula', 'cupos', 'reportes'],
    active: true,
    isBuiltIn: true,
    tourId: 'tour_comparison',
    referencePreview: {
      screenLabel: 'Comparativa anual → Gráficos y resumen interanual',
      highlightedControls: ['Selector de años', 'Gráfico de evolución', 'Tabla comparativa'],
      routeHint: 'Menú lateral → Comparativa anual',
    },
    updatedByUid: 'system',
    updatedByName: 'Documentación Oficial',
    updatedAtIso: '2026-12-17',
  },

  // 16. Cómo revisar la trazabilidad de los registros
  {
    id: 'tut_revisar_trazabilidad',
    scope: 'general',
    institutionId: 'GLOBAL',
    contentType: 'tutorial',
    module: 'audit',
    educationLevels: [],
    targetRoles: ['ADMINISTRADOR_GENERAL', 'ADMINISTRADOR_INSTITUCIONAL'],
    title: 'Cómo revisar la trazabilidad de los registros',
    summary: 'Control de responsables de alta/modificación y consulta del registro inmutable de auditoría.',
    body: 'Cada inscripción guarda de forma automática e inmutable qué usuario la creó, fecha/hora y número de inscripción, además de la última modificación. Todas las acciones quedan asentadas en el módulo Auditoría.',
    objective: 'Verificar quién creó, modificó o exportó información dentro de la institución.',
    prerequisites: 'Tener rol Administrador General, Administrador Institucional o permiso «Ver auditoría».',
    steps: [
      { title: 'Ver trazabilidad rápida en Inscripciones', detail: 'En cada fila y en la vista de edición de una inscripción figura el usuario creador, el número de inscripción y la última modificación.' },
      { title: 'Abrir el módulo Auditoría', detail: 'En el menú lateral, dentro de Administración, seleccioná «Auditoría».' },
      { title: 'Filtrar eventos administrativos', detail: 'Filtrá por tipo de acción (Creación, Modificación, Cambio de curso, Baja, Generación PDF, Exportación Excel, Configuración) o buscá por usuario o alumno.' },
      { title: 'Exportar respaldo de auditoría', detail: 'Si necesitás un informe de control, hacé clic en «Exportar auditoría» para descargar el detalle en Excel.' },
    ],
    expectedResult: 'Visualizás la cadena completa de responsabilidades sin posibilidad de alteración de los registros históricos.',
    commonErrors: [
      { problem: 'No veo el módulo Auditoría en el menú.', solution: 'El módulo Auditoría solo es visible para administradores o cuentas a las que se les habilitó el permiso «Ver auditoría».' },
    ],
    keywords: ['auditoria', 'trazabilidad', 'quien modifico', 'responsable', 'historial cambios', 'seguridad'],
    active: true,
    isBuiltIn: true,
    tourId: 'tour_audit',
    requiredPermission: 'canViewAudit',
    referencePreview: {
      screenLabel: 'Administración → Auditoría',
      highlightedControls: ['Filtro por tipo de acción', 'Buscador por usuario/alumno', 'Exportar auditoría'],
      routeHint: 'Menú lateral → Auditoría',
    },
    updatedByUid: 'system',
    updatedByName: 'Documentación Oficial',
    updatedAtIso: '2026-12-17',
  },

  // FAQs & Quick Guides
  {
    id: 'faq_aislamiento_institucional',
    scope: 'general',
    institutionId: 'GLOBAL',
    contentType: 'faq',
    module: 'institutions',
    educationLevels: [],
    targetRoles: [],
    title: '¿Los usuarios de otra escuela pueden ver los datos de mi institución?',
    summary: 'Aislamiento estricto multiinstitucional en la base de datos y en la interfaz.',
    body: 'No. Cada institución educativa tiene su propio identificador único y las reglas de seguridad de la base de datos bloquean cualquier consulta o modificación entre establecimientos distintos. Solo el Administrador General puede alternar entre instituciones o realizar pases institucionales autorizados.',
    objective: 'Comprender las garantías de aislamiento de datos entre establecimientos.',
    prerequisites: 'Ninguno.',
    steps: [],
    expectedResult: 'Cada escuela opera exclusivamente sobre su propia matrícula, legajos, ciclos y reportes.',
    commonErrors: [],
    keywords: ['aislamiento', 'privacidad', 'otra escuela', 'seguridad', 'multiinstitucional'],
    active: true,
    isBuiltIn: true,
    updatedByUid: 'system',
    updatedByName: 'Documentación Oficial',
    updatedAtIso: '2026-12-17',
  },
  {
    id: 'faq_niveles_tucuman',
    scope: 'general',
    institutionId: 'GLOBAL',
    contentType: 'faq',
    module: 'settings',
    educationLevels: [],
    targetRoles: [],
    title: '¿Qué niveles educativos de Tucumán soporta la plataforma?',
    summary: 'Niveles y modalidades configurables con estructuras de cursos y plantillas propias.',
    body: 'La plataforma soporta Educación Inicial (salas de 3, 4 y 5), Educación Primaria (1.º a 6.º grado), Educación Secundaria (Ciclo Básico y Orientado), Educación Superior (carreras y comisiones), Educación Técnico Profesional, Educación Especial, Educación Permanente de Jóvenes y Adultos (EPJA) y otras modalidades configurables.',
    objective: 'Conocer cómo se adapta la estructura académica y documental a cada nivel educativo.',
    prerequisites: 'Ninguno.',
    steps: [],
    expectedResult: 'Cada establecimiento utiliza la nomenclatura, turnos y plantilla de ficha correspondientes a su nivel.',
    commonErrors: [],
    keywords: ['niveles', 'inicial', 'primaria', 'secundaria', 'superior', 'tecnica', 'especial', 'epja', 'tucuman'],
    active: true,
    isBuiltIn: true,
    updatedByUid: 'system',
    updatedByName: 'Documentación Oficial',
    updatedAtIso: '2026-12-17',
  },
  {
    id: 'faq_asistente_solo_informativo',
    scope: 'general',
    institutionId: 'GLOBAL',
    contentType: 'faq',
    module: 'help',
    educationLevels: [],
    targetRoles: [],
    title: '¿El Asistente Virtual puede crear, editar o borrar inscripciones por mí?',
    summary: 'Alcance informativo del asistente y resguardo de datos personales.',
    body: 'En esta versión, el Asistente Virtual es exclusivamente informativo y de capacitación: te explica paso a paso cómo realizar cada procedimiento según la pantalla en la que estás y tus permisos, pero no ejecuta cambios automáticos ni accede a datos personales de los alumnos.',
    objective: 'Conocer el alcance seguro y las limitaciones del Asistente Virtual.',
    prerequisites: 'Ninguno.',
    steps: [],
    expectedResult: 'Todas las operaciones administrativas quedan siempre bajo control y responsabilidad trazable del usuario autenticado.',
    commonErrors: [],
    keywords: ['asistente', 'puede editar', 'puede borrar', 'inteligencia artificial', 'gemini', 'seguridad'],
    active: true,
    isBuiltIn: true,
    updatedByUid: 'system',
    updatedByName: 'Documentación Oficial',
    updatedAtIso: '2026-12-17',
  },
  {
    id: 'guia_rapida_inicio_ciclo',
    scope: 'general',
    institutionId: 'GLOBAL',
    contentType: 'guia_rapida',
    module: 'settings',
    educationLevels: [],
    targetRoles: ['ADMINISTRADOR_GENERAL', 'ADMINISTRADOR_INSTITUCIONAL'],
    title: 'Guía rápida: apertura de un nuevo ciclo lectivo en 4 pasos',
    summary: 'Checklist breve para preparar un nuevo año calendario antes de abrir inscripciones.',
    body: 'Seguí estos cuatro pasos al comenzar cada período de inscripciones para que el equipo administrativo pueda trabajar sin inconvenientes.',
    objective: 'Preparar un nuevo año calendario en pocos minutos.',
    prerequisites: 'Permiso de configuración académica.',
    steps: [
      { title: '1. Crear el nuevo año', detail: 'En Ciclos y oferta → Ciclos lectivos, creá el año (ej. 2028) copiando la oferta del año previo.' },
      { title: '2. Ajustar divisiones y cupos', detail: 'Revisá en Oferta académica si se abrieron nuevas divisiones o cambiaron turnos/cupos.' },
      { title: '3. Marcar como ciclo activo', detail: 'Establecé el estado «Abierto» y definilo como año predeterminado cuando comience la inscripción.' },
      { title: '4. Verificar usuarios autorizados', detail: 'Confirmá en Usuarios y roles que todo el personal tenga su cuenta activa y permisos correctos.' },
    ],
    expectedResult: 'El establecimiento queda listo para registrar ingresantes y reinscripciones del nuevo ciclo.',
    commonErrors: [],
    keywords: ['guia rapida', 'apertura', 'nuevo ciclo', 'checklist', 'comenzar año'],
    active: true,
    isBuiltIn: true,
    tourId: 'tour_settings',
    requiredPermission: 'canConfigureAcademic',
    updatedByUid: 'system',
    updatedByName: 'Documentación Oficial',
    updatedAtIso: '2026-12-17',
  },
  {
    id: 'sol_problemas_comunes',
    scope: 'general',
    institutionId: 'GLOBAL',
    contentType: 'solucion_problemas',
    module: 'general',
    educationLevels: [],
    targetRoles: [],
    title: 'Solución de problemas frecuentes de operación',
    summary: 'Diagnóstico rápido ante permisos faltantes, cursos vacíos, DNI duplicados o errores de descarga.',
    body: 'Antes de reportar un incidente técnico, revisá estas verificaciones rápidas que resuelven la mayoría de los inconvenientes cotidianos.',
    objective: 'Resolver con autonomía los bloqueos más habituales al cargar o exportar información.',
    prerequisites: 'Ninguno.',
    steps: [],
    expectedResult: 'Retomás la operación normal sin pérdida de datos.',
    commonErrors: [
      { problem: 'No encuentro un alumno que cargué ayer.', solution: 'Revisá el selector de «Ciclo lectivo» en la barra superior: es posible que estés mirando otro año calendario.' },
      { problem: 'No veo botones de edición, PDF o Excel.', solution: 'Los controles visibles dependen de tu rol y permisos. Consultá con el Administrador Institucional si necesitás habilitar un permiso adicional.' },
      { problem: 'El escudo no aparece en el PDF.', solution: 'Verificá en Instituciones que el escudo se haya guardado correctamente en formato PNG, JPG o SVG.' },
      { problem: 'Quiero cargar a un alumno y dice que el DNI ya existe.', solution: 'Utilizá la opción «Reinscribir alumno existente» en lugar de crear un legajo duplicado.' },
    ],
    keywords: ['problema', 'error', 'no aparece', 'no veo', 'bloqueado', 'duplicado', 'ayuda'],
    active: true,
    isBuiltIn: true,
    updatedByUid: 'system',
    updatedByName: 'Documentación Oficial',
    updatedAtIso: '2026-12-17',
  },
];

export function canUserAccessHelpItem(
  item: HelpContentItem,
  params: {
    userRole: UserRole;
    permissions: UserPermissions;
    educationLevel: EducationLevel;
    institutionId: string;
    enabledModules: AppSection[];
  }
): boolean {
  if (!item.active) return false;

  // Strict multi-tenant isolation
  if (item.scope === 'institucional' && item.institutionId !== params.institutionId) {
    if (params.userRole !== 'ADMINISTRADOR_GENERAL') return false;
  }

  // Filter by module enabled for this user
  if (
    item.module !== 'general' &&
    item.module !== 'help' &&
    !params.enabledModules.includes(item.module)
  ) {
    return false;
  }

  // Filter by required permission
  if (
    item.requiredPermission &&
    params.userRole !== 'ADMINISTRADOR_GENERAL' &&
    !params.permissions[item.requiredPermission]
  ) {
    return false;
  }

  // Filter by target roles
  if (
    item.targetRoles.length > 0 &&
    params.userRole !== 'ADMINISTRADOR_GENERAL' &&
    !item.targetRoles.includes(params.userRole)
  ) {
    return false;
  }

  // Filter by education level
  if (
    item.educationLevels.length > 0 &&
    !item.educationLevels.includes(params.educationLevel)
  ) {
    return false;
  }

  return true;
}

function normalizeSearchText(text: string): string {
  return text
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function retrieveRelevantKnowledge(params: {
  query: string;
  section: AppSection;
  items: HelpContentItem[];
  maxResults?: number;
}): HelpContentItem[] {
  const normQuery = normalizeSearchText(params.query);
  const queryTokens = normQuery.split(' ').filter((t) => t.length >= 3);

  const scored = params.items.map((item) => {
    let score = 0;

    if (item.module === params.section) score += 6;
    if (item.module === 'general') score += 1;

    const searchableTitle = normalizeSearchText(item.title);
    const searchableKeywords = normalizeSearchText(item.keywords.join(' '));
    const searchableBody = normalizeSearchText(
      `${item.summary} ${item.body} ${item.objective} ${item.steps.map((s) => `${s.title} ${s.detail}`).join(' ')}`
    );

    if (normQuery.length >= 4 && searchableTitle.includes(normQuery)) {
      score += 18;
    }

    for (const token of queryTokens) {
      if (searchableTitle.includes(token)) score += 6;
      if (searchableKeywords.includes(token)) score += 5;
      if (searchableBody.includes(token)) score += 2;
    }

    // Slight preference for institutional overrides matching the query
    if (!item.isBuiltIn && score > 0) score += 2;

    return { item, score };
  });

  scored.sort((a, b) => b.score - a.score);
  const top = scored.filter((s) => s.score > 0).slice(0, params.maxResults ?? 6);
  if (top.length > 0) return top.map((t) => t.item);

  // Fallback to current module tutorials/help
  return params.items
    .filter((i) => i.module === params.section || i.module === 'general')
    .slice(0, params.maxResults ?? 4);
}
