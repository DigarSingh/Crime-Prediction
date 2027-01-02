import React from 'react';
import { Link } from 'react-router-dom';
import { Card, PageHeader } from './ui';

const support = 'shivakoranga2004@gmail.com';
const deletion = 'mailto:' + support + '?subject=' + encodeURIComponent('Delete my CrimeSafe AI account') +
  '&body=' + encodeURIComponent('Please delete my CrimeSafe AI account and its associated saved places and watchlist. Please confirm when complete.');
const link = 'text-accent underline break-all';

export default function Privacy({ removal = false }) {
  return <article className="max-w-2xl mx-auto space-y-4 text-sm leading-relaxed">
    <PageHeader title={removal ? 'Delete your CrimeSafe AI account' : 'CrimeSafe AI privacy policy'}
      description={removal ? 'Request deletion by email, even if you no longer have the app.' : 'Applies to the CrimeSafe AI Android app and website. Updated 2 January 2027.'} />
    {removal ? <>
      <Card padding="p-4 sm:p-6" className="space-y-3">
        <h2 className="font-bold text-base">Request deletion</h2>
        <ol className="list-decimal pl-5 space-y-2">
          <li>Use the email address you used to register with CrimeSafe AI.</li>
          <li>Send a message to <a className={link} href={deletion}>{support}</a> with the subject “Delete my CrimeSafe AI account”.</li>
          <li>Check your inbox for a reply. Support may need to verify that you own the account. Never send passwords, codes or journey links.</li>
        </ol>
        <a className="inline-flex min-h-11 items-center bg-[#175c76] text-white px-4 rounded-lg font-semibold" href={deletion}>Open email draft</a>
        <p>Review and send the draft in your email app. Opening it leaves your account unchanged. If you lost access to your email, contact support for help verifying ownership.</p>
      </Card>
      <Card padding="p-4 sm:p-6" className="space-y-3">
        <h2 className="font-bold text-base">What the request covers</h2>
        <p>Request removal of your sign-in profile, active sessions, cloud destinations and account watchlist. Support processes requests manually. Ask for confirmation and the expected completion date in your email.</p>
        <p>Device saves, trusted contacts and offline routes remain on your device until you remove them or clear app data. Remove individual destinations under <Link className={link} to="/account">Account &amp; places</Link>.</p>
        <p>Risk history, prediction favorites, incident reports and SOS records are stored separately from account sign-in. Ask support about a specific record using its reference and approximate date. Security logs and backups may persist after account deletion. Ask support which records remain and for how long.</p>
        <Link className={link} to="/privacy">Read the privacy policy</Link>
      </Card>
    </> : <>
      <Card padding="p-4 sm:p-6" className="space-y-3">
        <h2 className="font-bold text-base">Locations and journeys</h2>
        <p>When you request a route, nearby reports, emergency services or a risk estimate, CrimeSafe processes coordinates and search terms. Map, geocoding and routing providers may receive the map area, coordinates, search terms and network information needed to fulfil those requests.</p>
        <p>During navigation, CrimeSafe reads GPS even when the Android screen is locked. It sends your location to the CrimeSafe service for nearby reports about every 30 seconds and may send it for rerouting. End the journey to stop tracking. You can also revoke location permission in device settings.</p>
        <p>Live sharing starts only when you confirm it. Anyone with the link can view your latest shared location and check-in status. Links expire within two hours. Ending sharing clears the shared coordinates when the server receives the request. The service removes expired journeys during cleanup and clears fixes older than two minutes during cleanup.</p>
        <h2 className="font-bold text-base">Accounts and saved data</h2>
        <p>Neon Auth processes your name, email and sign-in credentials. The app uses a session to access your account. Choosing account storage sends the destination name and coordinates to your watchlist. You can remove account places individually or request account deletion.</p>
        <p>Device destinations, offline routes and trusted contacts are stored locally and remain after sign-out. On GitHub Pages, contacts and device destinations last only until reload. Opening an SMS draft gives your messaging app the chosen number and message. You choose whether to send it.</p>
        <p>Risk checks and prediction favorites may store coordinates, labels, results and a client identifier on the server. Reports and SOS submissions may contain your location, text and any details you provide. Verified incidents may appear publicly. Avoid including personal information in reports. If you request an AI brief, the service sends the selected area and relevant forecast details to its AI provider.</p>
        <h2 className="font-bold text-base">Notifications and service providers</h2>
        <p>Optional Android public alerts use Firebase Cloud Messaging, which processes an installation identifier and messaging token. Turn public alerts off in the app to unsubscribe. Android settings control whether notifications appear.</p>
        <p>CrimeSafe uses HTTPS for its online services. Hosting, database, authentication and map providers process requests and may log network details such as IP addresses. Account data remains until removed. Independent operational records and backups can have different retention periods. Contact support for details or removal of a specific record.</p>
        <h2 className="font-bold text-base">Your choices</h2>
        <p><Link className={link} to="/delete-account">Request account and data deletion</Link> or email CrimeSafe AI support at <a className={link} href={'mailto:' + support}>{support}</a> with privacy questions.</p>
      </Card>
    </>}
  </article>;
}
