import {createFileRoute} from '@tanstack/react-router'
import {translateDocumentTitle} from '../../../server/documentTitleTranslation'
export const Route=createFileRoute('/api/documents/translate-title')({server:{handlers:{POST:({request})=>translateDocumentTitle(request)}}})
