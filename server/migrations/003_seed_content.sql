-- 003_seed_content.sql
-- Datos iniciales del juego (mismos que los seeds del frontend en App/src/lib).
-- Idempotente: se puede aplicar sobre una base con datos.

INSERT INTO object_definitions (
  id, name, description, rarity, benefit, benefit_type, benefit_value,
  icon_url, origin, is_active
) VALUES
  ('object-01', 'Teclado Mecánico', 'Un teclado compacto con switches de precisión. Puro estilo retro.', 'Inusual', 'Estilo retro para tu criatura', 'Cosmetic', 0, '/monster-assets/objects/object-01.svg', 'BilboStack', true),
  ('object-02', 'Paleta de Diseño', 'Una paleta digital con los colores de la marca. Creatividad al máximo.', 'Singular', 'Aspecto creativo desbloqueado', 'Cosmetic', 0, '/monster-assets/objects/object-02.svg', 'BilboStack', true),
  ('object-03', 'Café de Madrugada', 'El combustible de todo developer. Despierta tu Expertise.', 'Inusual', '+1 Expertise al equiparlo', 'ExpertiseBoost', 1, '/monster-assets/objects/object-03.svg', 'Zona de café', true),
  ('object-04', 'Monitor UltraWide', 'Más píxeles, más contexto, menos scroll.', 'Singular', '+1 Expertise al equiparlo', 'ExpertiseBoost', 1, '/monster-assets/objects/object-04.svg', 'BilboStack', true),
  ('object-05', 'Tablero Kanban', 'Columnas, post-its y un flujo de trabajo impecable.', 'Inusual', 'Aspecto de planificación desbloqueado', 'Cosmetic', 0, '/monster-assets/objects/object-05.svg', 'BilboStack', true),
  ('object-06', 'Auriculares Noise-Cancelling', 'Silencio absoluto para entrar en flow.', 'Singular', 'Aspecto de concentración desbloqueado', 'Cosmetic', 0, '/monster-assets/objects/object-06.svg', 'BilboStack', true),
  ('object-07', 'Lupa Cazabugs', 'Encuentra el bug antes de que te encuentre a ti.', 'Singular', '+1 Expertise al equiparlo', 'ExpertiseBoost', 1, '/monster-assets/objects/object-07.svg', 'Zona de retos', true),
  ('object-08', 'Bicho de Circuito', 'Una criatura digital que vive entre las pistas del PCB.', 'Único', 'Compañero especial de criatura', 'Special', 0, '/monster-assets/objects/object-08.svg', 'Networking', true),
  ('object-09', 'Portátil de Batalla', 'Compilaciones rápidas y cero ventilador. Pura potencia.', 'Épico', '+2 Expertise al equiparlo', 'ExpertiseBoost', 2, '/monster-assets/objects/object-09.svg', 'BilboStack', true),
  ('object-10', 'Termo Infinito', 'Café caliente hasta la última charla del día.', 'Inusual', 'Aspecto de resistencia desbloqueado', 'Cosmetic', 0, '/monster-assets/objects/object-10.svg', 'Zona de café', true),
  ('object-11', 'Módulo NVMe', 'Velocidad de lectura absurda para tus datos.', 'Único', 'Almacenamiento legendario desbloqueado', 'Special', 0, '/monster-assets/objects/object-11.svg', 'Inetum', true),
  ('object-12', 'Pendrive Veloz', 'Todo tu stack cabe en el bolsillo.', 'Inusual', 'Aspecto de portabilidad desbloqueado', 'Special', 0, '/monster-assets/objects/object-12.svg', 'Networking', true),
  ('object-13', 'Acreditación VIP', 'Acceso a los mejores after-parties del evento.', 'Épico', 'Título "VIP" desbloqueado', 'Title', 0, '/monster-assets/objects/object-13.svg', 'Organización', true),
  ('object-14', 'Stream Deck', 'Seis teclas para dominar cualquier directo.', 'Único', 'Aspecto de control total desbloqueado', 'Special', 0, '/monster-assets/objects/object-14.svg', 'BilboStack', true),
  ('object-15', 'Libreta de Management', 'Notas, acuerdos y próximos pasos. El poder del orden.', 'Inusual', 'Aspecto de liderazgo desbloqueado', 'Cosmetic', 0, '/monster-assets/objects/object-15.svg', 'Inetum', true),
  ('object-16', 'Smartwatch Cuántico', 'Mide tu pulso cuando compilas en producción.', 'Legendario', 'Aspecto legendario desbloqueado', 'Special', 0, '/monster-assets/objects/object-16.svg', 'BilboStack', true)
ON CONFLICT (id) DO NOTHING;

INSERT INTO achievement_definitions (
  id, name, description, icon, hidden, is_active, condition_type, condition_target
) VALUES
  ('first-contact', 'Primer contacto', 'Añade a tu primer contacto', '🤝', false, true, 'contacts', 1),
  ('networker', 'Networker', 'Consigue 5 contactos', '🕸️', false, true, 'contacts', 5),
  ('social-butterfly', 'Social Butterfly', 'Consigue 15 contactos', '🦋', false, true, 'contacts', 15),
  ('first-blood', 'First Blood', 'Gana tu primer combate', '⚔️', false, true, 'battle_wins', 1),
  ('gladiator', 'Gladiador', 'Gana 5 combates', '🏆', false, true, 'battle_wins', 5),
  ('battle-veteran', 'Veterano', 'Participa en 10 combates', '🛡️', false, true, 'battles', 10),
  ('diverse-network', 'Red Diversa', 'Conecta con al menos 4 arquetipos diferentes', '🌈', false, true, 'archetypes', 4),
  ('all-archetypes', 'Coleccionista', 'Conecta con los 8 arquetipos', '🧩', true, true, 'archetypes', 8),
  ('expert', 'Experto', 'Alcanza 50 puntos de Expertise', '⚡', false, true, 'expertise', 50),
  ('aura-master', 'Maestro del Aura', 'Alcanza 50 puntos de Aura Tech', '✨', false, true, 'aura', 50),
  ('evolved', 'Evolución', 'Evoluciona tu criatura por primera vez', '🧬', false, true, 'total', 20),
  ('max-evolution', 'Forma Final', 'Alcanza la evolución máxima', '👑', true, true, 'total', 120)
ON CONFLICT (id) DO NOTHING;

INSERT INTO mission_definitions (
  id, name, description, type, objective_type, objective_target,
  reward_expertise, reward_aura_tech, reward_object_id, is_active
) VALUES
  ('mission-first-contact', 'Primer movimiento', 'Añade tu primer contacto al pasar el QR.', 'base', 'contacts', 1, 0, 3, null, true),
  ('mission-first-battle', 'Primer combate', 'Juega tu primer combate de preguntas.', 'base', 'battles', 1, 2, 1, null, true),
  ('mission-first-talk', 'Primera charla', 'Haz check-in en una charla de BilboStack.', 'base', 'talks', 1, 0, 5, null, true),
  ('mission-network-3', 'Red de tres', 'Consigue 3 contactos.', 'base', 'contacts', 3, 3, 3, 'object-09', true),
  ('mission-diverse-3', 'Arquitecto de red', 'Conecta con 3 arquetipos distintos.', 'base', 'archetypes', 3, 0, 5, 'object-16', true),
  ('mission-expert-20', 'Mente experta', 'Alcanza 20 puntos de Expertise.', 'base', 'expertise', 20, 0, 5, null, true),
  ('mission-achiever-1', 'Cazador de logros', 'Desbloquea tu primer logro.', 'base', 'achievements', 1, 0, 2, null, true)
ON CONFLICT (id) DO NOTHING;

INSERT INTO talks (talk_id, title, speaker, sort_order) VALUES
  ('reconstruyendo-equipo-plataforma-ted-lasso', 'Reconstruyendo un equipo de Plataforma con el playbook de Ted Lasso', 'Anastasia Kondratieva', 1),
  ('nuestro-viaje-greenfield', 'Nuestro viaje por el greenfield', 'Eli Maruenda Joya y Anna Romagosa Rovira', 2),
  ('ia-en-la-empresa-mas-alla-del-hype', 'IA en la empresa: activando su valor más allá del hype', 'Anna Via Baraldés', 3),
  ('comunidades-desde-dentro-empresa', 'Las comunidades no están muertas: cómo crear comunidad desde dentro de una empresa', 'Borja Pérez Francés', 4),
  ('evolucion-tecnologia-cine', 'La evolución de la tecnología en el cine: del cinematógrafo a la inteligencia artificial', 'Carolina Jiménez García', 5),
  ('sigue-importando-el-codigo', '¿Sigue importando el código?', 'Gorka Moreno Asín', 6),
  ('algoritmo-de-la-cooperacion', 'El algoritmo de la cooperación', 'Maica Trinidad', 7),
  ('perturbacion-fuerza-agile', 'Una perturbación en la fuerza Agile', 'María Berenguer Caballero', 8),
  ('funk-conversacion-pendiente-gandalf', 'ᚠunk: la conversación pendiente de los desarrolladores de tecnología con Gandalf', 'Pablo Ruiz Múzquiz', 9),
  ('gestion-producto-todos-pueden-construir', 'Gestión de producto cuando todo el mundo puede construir', 'Vanesa Tejada Muñoz', 10)
ON CONFLICT (talk_id) DO NOTHING;
