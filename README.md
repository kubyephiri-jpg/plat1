# Aletwende Platform (Bolt-ready)
npm install
npm run dev      # local
npm run build    # outputs dist/ (static site)
No environment variables needed. Backend URL: src/lib/backend.ts. Firebase config: top of src/App.tsx.
Admin login needs a Firebase user with the custom claim admin=true.
