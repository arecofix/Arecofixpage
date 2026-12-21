/**
 * Development Environment Configuration
 * 
 * SECURITY NOTE: API keys should be stored in .env file (not committed to Git)
 * For now, we keep the keys here but they should be moved to environment variables
 * in a production setup with proper build-time replacement.
 * 
 * TODO: Implement proper environment variable injection at build time
 */
import { Environment } from './environment.model';

export const environment: Environment = {
  production: false,
  appName: 'Arecofix',
  // ... (keep existing properties)
  apiUrl: 'https://arecofix.com.ar',
  baseUrl: 'https://arecofix.com.ar',

  // Supabase Configuration
  // Auth y datos apuntan al entorno local en la VPS.
  supabaseUrl: 'https://db.arecofix.com.ar',
  supabaseDataUrl: 'https://db.arecofix.com.ar',
  supabaseKey: 'eyJ0eXAiOiJKV1QiLCJhbGciOiJIUzI1NiJ9.eyJyb2xlIjoiYW5vbiIsImlzcyI6InN1cGFiYXNlIiwiaWF0IjoxNzkyODk0OTg3LCJleHAiOjIxMDgyNTQ5ODd9.bv4ev9v3YD47JrDN0qDyN5MlWYNxTxiqtNhocDcp99g',

  authRedirectUrl: 'http://localhost:4200',
  enableProfileUpsert: false,
  // Realtime activo también en dev: sin esto SupabaseService usa DummyWebSocket
  // y los canales postgres_changes nunca reciben eventos.
  enableRealtime: true,
  flaskApiUrl: 'http://localhost:5000/api',

  // RAG Chatbot Worker (Fase 3 - backend proxy)
  chatbotWorkerUrl: 'https://arecofix-rag-chatbot.ezequielenrico15.workers.dev',
  embeddingWorkerUrl: 'https://arecofix-embedding-ingestion.ezequielenrico15.workers.dev',

  // Analytics Configuration Removed

  // WhatsApp Configuration
  whatsappToken: 'YOUR_WHATSAPP_TOKEN',
  metaMarketingToken: 'YOUR_META_MARKETING_TOKEN',
  whatsappPhoneNumberId: 'YOUR_WHATSAPP_PHONE_NUMBER_ID',
  whatsappBusinessAccountId: 'YOUR_WHATSAPP_BUSINESS_ACCOUNT_ID',
  whatsappAppId: 'YOUR_WHATSAPP_APP_ID',
  whatsappApiUrl: 'https://graph.facebook.com/v22.0',

  // Contact Information
  contact: {
    whatsappNumber: '5491125960900',
    socialMedia: {
      facebook: 'https://www.facebook.com/ArecoFix/',
      instagram: 'https://www.instagram.com/ArecoFix/',
      github: 'https://github.com/arecofix',
      linkedin: 'https://www.linkedin.com/in/ezequiel-enrico/',
      youtube: 'https://www.youtube.com/@Arecofix',
      googleMaps: 'https://g.page/r/CQeBPqhRjbRzEAE/review'
    }
  },

  externalUrls: {
    gsm: {
      samsung_usb: 'https://developer.samsung.com/android-usb-driver',
      odin: 'https://odindownload.com/',
      xiaomi_adb: 'https://github.com/Szaki/XiaomiADBFastbootTools',
      platform_tools: 'https://developer.android.com/studio/releases/platform-tools',
      flexihub: 'https://www.flexihub.com/download/',
      radmin_vpn: 'https://www.radmin-vpn.com/',
      usb_redirector: 'https://www.incentivespro.com/downloads.html',
      rustdesk: 'https://rustdesk.com/',
      teamviewer: 'https://www.teamviewer.com/download/',
      ultraviewer: 'https://www.ultraviewer.net/en/download.html',
      psiphon: 'https://psiphon.ca/en/download.html',
      anydesk: 'https://anydesk.com/en/downloads',
      virtualhere: 'https://www.virtualhere.com/usb_client_software',
      samfw: 'https://samfw.com/blog/samfw-tool',
      samfirm: 'https://samfirmtool.com/',
      tres_u_tools: 'http://www.3u.com/',
      unlocktool: 'https://unlocktool.net',
      chimeratool: 'https://chimeratool.com',
      z3x_team: 'https://z3x-team.com',
      sigmakey: 'https://sigmakey.com'
    },
    portfolio: {
      cv: 'assets/img/portfolio/Ezequiel_Enrico_CV.pdf'
    }
  },
  downloads: {
    desktopSetupUrl: 'https://github.com/arecofix/Arecofixpage/releases/latest/download/Arecofix-setup.exe'
  },
  allowedApiHosts: [
    'arecofix.com.ar',
    'www.arecofix.com.ar',
    'staging.arecofix.com.ar',
    'localhost',
    '127.0.0.1'
  ]
};
