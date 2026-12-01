import {cronJobs} from 'convex/server'
import {internal} from './_generated/api'
const crons=cronJobs()
// Bounded purge; recurring deletion also runs when analytics collection is disabled.
crons.interval('engagement retention',{hours:1},internal.analytics.purge,{})
crons.interval('intelligence quota retention',{hours:1},internal.intelligence.purge,{})
crons.interval('upload ticket retention',{minutes:5},internal.documents.purgeUploadTickets,{})
crons.interval('document ticket retention',{minutes:5},internal.documents.purgeTickets,{})
crons.interval('email outbox sweep',{minutes:10},internal.outbox.sweep,{})
crons.interval('editorial recovery retention',{hours:1},internal.admin.purgeRecovery,{})
crons.interval('editorial notice retention',{hours:1},internal.admin.purgeEditorialNotices,{})
crons.interval('editorial scheduled publication',{minutes:1},internal.admin.runScheduledPublications,{})
export default crons
